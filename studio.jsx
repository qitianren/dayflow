import React, { useState, useEffect, useRef } from 'react'
import { Button, Small, Modal, Field, Select, Title, id, useApp } from './ui.jsx'
import { Lock, ArrowRight, Plus, Trash2 } from 'lucide-react'
import { download } from './notes.jsx'
import Editor from '@toast-ui/editor'
import '@toast-ui/editor/dist/toastui-editor.css'
import '@toast-ui/editor/dist/i18n/zh-cn'
import DOMPurify from 'dompurify'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import hljs from 'highlight.js/lib/common'
const b64 = (a) => new Uint8Array(a).toBase64()
const bytes = (s) => Uint8Array.fromBase64(s)
const utf = new TextEncoder()
async function keyFor(password, salt) {
  const key = await crypto.subtle.importKey('raw', utf.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function seal(value, p) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const enc = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await keyFor(p, salt),
    utf.encode(JSON.stringify(value)),
  )
  return { v: 1, iv: b64(iv), salt: b64(salt), content: b64(enc) }
}
export async function unseal(obj, p) {
  if (obj.v !== 1) throw Error()
  const dec = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes(obj.iv) },
    await keyFor(p, bytes(obj.salt)),
    bytes(obj.content),
  )
  return JSON.parse(new TextDecoder().decode(dec))
}
export function Vault({ note, source }) {
  const { close, toast, save, trash } = useApp()
  const [data, set] = useState(
    note ? null : { title: source?.title || '', body: source?.body || '', files: [], versions: [] },
  )
  const [pwd, P] = useState(''),
    [confirm, C] = useState(''),
    [busy, B] = useState(false)
  const initial = useRef()
  async function run(e) {
    e.preventDefault()
    if (!note && pwd !== confirm) return toast('两次输入的口令不同')
    B(true)
    try {
      if (!data) {
        const v = await unseal(note.sealed, pwd)
        initial.current = v
        set(v)
      } else {
        const versions = initial.current
          ? [{ ...initial.current, versions: [], at: Date.now() }, ...data.versions].slice(0, 5)
          : []
        const value = { ...data, versions }
        if (source)
          for (const f of [
            ...(source.files || []),
            ...(source.images || []).map((id, i) => ({ id, name: '图片' + (i + 1) })),
          ]) {
            const res = await fetch('/files/' + f.id)
            if (!res.ok) throw Error()
            value.files = [...value.files, { name: f.name, content: b64(await res.arrayBuffer()) }]
          }
        const sealed = await seal(value, pwd)
        if (JSON.stringify(sealed).length > 30000000) return toast('内容与历史版本超过 30 MB，请减少附件')
        if (
          await save({ type: 'vault', id: id(), title: '加密便签', ...note, sealed }, '已加密保存并锁定')
        )
          close()
      }
    } catch {
      toast(data ? '无法加密，请检查附件与浏览器支持' : '口令错误或密文已损坏')
    } finally {
      B(false)
    }
  }
  return (
    <Modal name="加密便签" close={close}>
      <form className="fields" onSubmit={run}>
        <small>
          仅在此窗口内解密。关闭会丢弃未提交的改动。请牢记独立口令，无法找回。加密便签不参加搜索与速记。
        </small>
        {source && <p className="alert">此操作创建加密副本。原便签、历史和之前的备份仍保留原文。</p>}
        {(!note || !data) && (
          <Field
            type="password"
            label="独立口令"
            required
            minLength={8}
            value={pwd}
            onChange={(e) => P(e.target.value)}
          />
        )}
        {!note && (
          <Field
            type="password"
            label="重复口令"
            required
            value={confirm}
            onChange={(e) => C(e.target.value)}
          />
        )}
        {data && (
          <>
            <Field
              label="私密标题"
              value={data.title}
              onChange={(e) => set({ ...data, title: e.target.value })}
            />
            <textarea
              rows={8}
              placeholder="加密正文"
              value={data.body}
              onChange={(e) => set({ ...data, body: e.target.value })}
            />
            <label className="btn">
              添加加密附件
              <input
                hidden
                type="file"
                onChange={async (e) => {
                  const f = e.target.files[0]
                  if (!f) return
                  if (f.size > 5e6) return toast('单个附件限 5 MB')
                  const content = b64(await f.arrayBuffer())
                  set({ ...data, files: [...data.files, { name: f.name, content }] })
                }}
              />
            </label>
            {data.files.map((f, i) => (
              <div className="between" key={i}>
                <Button onClick={() => download(f.name, bytes(f.content), 'application/octet-stream')}>
                  {f.name} · 导出明文
                </Button>
                <Button onClick={() => set({ ...data, files: data.files.filter((x) => x !== f) })}>
                  移除
                </Button>
              </div>
            ))}
            {data.versions.map((v, i) => (
              <Button key={i} onClick={() => set({ ...v, versions: data.versions })}>
                载入历史 · {new Date(v.at).toLocaleString()}
              </Button>
            ))}
          </>
        )}
        <div className="actions">
          {note && data && (
            <Button
              onClick={async () => {
                if (await trash(note)) close()
              }}
            >
              移入回收站
            </Button>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? '处理中…' : data ? '加密保存' : '解锁便签'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
import { retainSource } from './blocks.mjs'
export function Rich({ value, onChange }) {
  const root = useRef(),
    cb = useRef(),
    editor = useRef(),
    { upload } = useApp()
  const [epoch, refresh] = useState(0)
  const last = useRef(value)
  cb.current = onChange
  useEffect(() => {
    let alive = true
    const ed = new Editor({
      el: root.current,
      height: '470px',
      initialValue: value,
      initialEditType: 'wysiwyg',
      language: 'zh-CN',
      hideModeSwitch: true,
      usageStatistics: false,
      hooks: {
        addImageBlobHook: async (blob, insert) => {
          const asset = await upload(blob)
          if (asset && alive) insert('/files/' + asset, '图片')
        },
      },
      customHTMLSanitizer: (html) =>
        DOMPurify.sanitize(html, {
          FORBID_TAGS: ['script', 'iframe', 'video', 'audio', 'style', 'object'],
          FORBID_ATTR: ['style', 'srcset', 'target'],
        }),
    })
    let original = value,
      normalized = ed.getMarkdown()
    ed.on('change', () => {
      if (alive) {
        const body = retainSource(original, normalized, ed.getMarkdown())
        if (body !== last.current) {
          last.current = body
          cb.current(body, original)
        }
      }
    })
    editor.current = ed
    return () => {
      alive = false
      ed.destroy()
    }
  }, [epoch])
  // Recreate on external edits so an outdated rich document cannot overwrite them.
  useEffect(() => {
    if (editor.current && last.current !== value) {
      last.current = value
      refresh((n) => n + 1)
    }
  }, [value])
  return <div className="rich" ref={root} />
}
export function Code({ source, lang }) {
  const html =
    lang && hljs.getLanguage(lang)
      ? hljs.highlight(source, { language: lang }).value
      : hljs.highlightAuto(source.slice(0, 50000)).value
  return (
    <pre className="hljs">
      <button className="link" onClick={() => navigator.clipboard.writeText(source)}>
        复制
      </button>
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  )
}
export function Formula({ source }) {
  try {
    return (
      <div
        className="formula"
        dangerouslySetInnerHTML={{
          __html: katex.renderToString(source, {
            trust: false,
            displayMode: true,
            maxExpand: 200,
            maxSize: 12,
          }),
        }}
      />
    )
  } catch {
    return <code>{source}</code>
  }
}
export function Files({ value = [], set }) {
  const { upload } = useApp()
  return (
    <div className="row wrap">
      {value.map((f, i) => (
        <span key={i}>
          <a className="link" download={f.name} href={'/files/' + f.id}>
            {f.name} · {Math.ceil(f.size / 1024)} KB
          </a>{' '}
          <button type="button" onClick={() => set(value.filter((a) => a !== f))}>
            ×
          </button>
        </span>
      ))}
      <label className="btn">
        添加附件
        <input
          hidden
          type="file"
          onChange={async (e) => {
            const file = e.target.files[0]
            if (!file) return
            const hash = await upload(new Blob([file], { type: 'application/octet-stream' }))
            if (hash) set([...value, { id: hash, name: file.name, size: file.size }])
          }}
        />
      </label>
    </div>
  )
}
export function Canvas({ notes, choose, graph }) {
  const { save, of } = useApp()
  const blank = {
    id: 'board',
    type: 'canvas',
    title: '自由画布',
    positions: {},
    lines: [],
    hidden: [],
    zoom: 1,
    x: 32,
    y: 36,
  }
  const record = of('canvas')[0] || blank
  const [map, M] = useState(graph ? blank : record),
    [from, F] = useState(''),
    [undo, U] = useState(),
    [group, G] = useState('')
  const drag = useRef(),
    board = useRef(),
    latest = useRef(map)
  const [rootNote, locate] = useState(''),
    [depth, setDepth] = useState('1')
  const available = notes.filter((n) => !map.hidden.includes(n.id))
  const pos = (n, i) =>
    map.positions[n.id] || { x: (i % 3) * 248, y: Math.floor(i / 3) * 182, w: 215, h: 146 }
  const edges = graph
    ? available.flatMap((n) =>
        available
          .filter(
            (m) =>
              n.id !== m.id &&
              (n.body.includes('[[' + m.title + ']]') || n.body.includes('[[' + m.id + '|')),
          )
          .map((m) => [n.id, m.id]),
      )
    : map.lines
  const found = new Set([rootNote])
  if (graph && rootNote)
    for (let i = 0; i < +depth; i++) {
      const layer = new Set(found)
      for (const [a, b] of edges) {
        if (layer.has(a)) found.add(b)
        if (layer.has(b)) found.add(a)
      }
    }
  const nodes = graph && rootNote ? available.filter((x) => found.has(x.id)) : available
  const point = (id) => {
    const i = nodes.findIndex((n) => n.id === id)
    return i < 0 ? null : pos(nodes[i], i)
  }
  async function update(fields, commit = true) {
    const v = { ...latest.current, ...fields }
    M(v)
    latest.current = v
    if (commit && !graph) {
      const r = await save(v, null)
      if (r) {
        latest.current = { ...latest.current, rev: r.rev }
        M(latest.current)
      }
    }
  }
  const wheel = useRef()
  useEffect(() => {
    const el = board.current
    const scroll = (e) => {
      e.preventDefault()
      update({ zoom: Math.min(2, Math.max(0.3, latest.current.zoom - e.deltaY * 0.001)) }, false)
      clearTimeout(wheel.current)
      wheel.current = setTimeout(() => update({}), 350)
    }
    el.addEventListener('wheel', scroll, { passive: false })
    return () => el.removeEventListener('wheel', scroll)
  }, [])
  function down(e, n, i, size = false) {
    if (e.target.closest('button,input')) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { n, x: e.clientX, y: e.clientY, base: n ? pos(n, i) : map, size }
  }
  function move(e) {
    const d = drag.current
    if (!d) return
    const x = e.clientX - d.x,
      y = e.clientY - d.y,
      b = d.base,
      z = map.zoom
    if (!d.n) update({ x: b.x + x, y: b.y + y }, false)
    else
      update(
        {
          positions: {
            ...map.positions,
            [d.n.id]: {
              ...b,
              ...(d.size
                ? { w: Math.max(180, b.w + x / z), h: Math.max(120, b.h + y / z) }
                : { x: b.x + x / z, y: b.y + y / z }),
            },
          },
        },
        false,
      )
  }
  return (
    <section className="card fields">
      <div className="row wrap">
        <b>{graph ? '引用图谱' : '自由画布'}</b>
        {graph && (
          <>
            <Select
              aria-label="中心便签"
              value={rootNote}
              options={{ '': '全部引用', ...Object.fromEntries(notes.map((n) => [n.id, n.title])) }}
              onChange={(e) => locate(e.target.value)}
            />
            <Select
              value={depth}
              aria-label="引用层数"
              options={{ 1: '一层', 2: '两层', 3: '三层' }}
              onChange={(e) => setDepth(e.target.value)}
            />
          </>
        )}
        <Button
          onClick={() => {
            U(map)
            update({ ...blank, lines: map.lines, hidden: map.hidden, rev: map.rev })
          }}
        >
          自动排列
        </Button>
        {undo && (
          <Button
            onClick={() => {
              update({ ...undo, rev: map.rev })
              U(null)
            }}
          >
            撤销排列
          </Button>
        )}
        <Button onClick={() => update({ zoom: 1, x: 32, y: 36 })}>
          {Math.round(map.zoom * 100)}% · 回到原点
        </Button>
        {!graph && (
          <>
            <Button onClick={() => update({ hidden: [] })}>显示移除项</Button>
            <input
              className="inlineInput"
              placeholder="分组名"
              value={group}
              onChange={(e) => G(e.target.value)}
            />
          </>
        )}
        <small>{from ? '选择另一张卡片连线，再连一次可取消' : '滚轮缩放，拖动空白区域平移'}</small>
      </div>
      <div
        className="canvas"
        ref={board}
        onPointerDown={(e) => down(e)}
        onPointerMove={move}
        onPointerUp={() => {
          if (drag.current) {
            drag.current = null
            update({})
          }
        }}
      >
        <div
          style={{
            transform: 'translate(' + map.x + 'px,' + map.y + 'px) scale(' + map.zoom + ')',
            transformOrigin: '0 0',
          }}
        >
          <svg style={{ overflow: 'visible', position: 'absolute', pointerEvents: 'none' }}>
            {edges.map(([a, b], i) => {
              const s = point(a),
                t = point(b)
              return s && t ? (
                <line
                  key={i}
                  x1={s.x + s.w / 2}
                  y1={s.y + s.h / 2}
                  x2={t.x + t.w / 2}
                  y2={t.y + t.h / 2}
                  stroke="var(--brand)"
                  strokeWidth="2"
                />
              ) : null
            })}
          </svg>
          {nodes.map((n, i) => {
            const p = pos(n, i)
            return (
              <article
                key={n.id}
                onPointerDown={(e) => down(e, n, i)}
                style={{ left: p.x, top: p.y, width: p.w, height: p.h, background: n.color || '#fff4bd' }}
              >
                <button onClick={() => choose(n)}>
                  <b>{n.title || '未命名便签'}</b>
                </button>
                <p>{n.body.slice(0, 120)}</p>
                <footer>
                  {!graph && (
                    <>
                      <button
                        onClick={() => {
                          if (!from) return F(n.id)
                          if (from !== n.id) {
                            const line = [from, n.id].sort()
                            update({
                              lines: edges.some((x) => x.join() === line.join())
                                ? edges.filter((x) => x.join() !== line.join())
                                : [...edges, line],
                            })
                          }
                          F('')
                        }}
                      >
                        {from === n.id ? '取消' : '连线'}
                      </button>
                      <button
                        onClick={() =>
                          update({ positions: { ...map.positions, [n.id]: { ...p, group } } })
                        }
                      >
                        {p.group || '分组'}
                      </button>
                      <button onClick={() => update({ hidden: [...map.hidden, n.id] })}>
                        从画布移除
                      </button>
                    </>
                  )}
                  <i onPointerDown={(e) => down(e, n, i, true)}>◢</i>
                </footer>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
export function ImportNote() {
  const { save, close, go } = useApp(),
    [o, set] = useState()
  return (
    <Modal name="导入便签" close={close}>
      <input
        type="file"
        accept=".txt,.md,.html"
        onChange={async (e) => {
          const file = e.target.files[0]
          if (!file) return
          let body = await file.text()
          if (/html?$/i.test(file.name)) {
            const t = document.createElement('template')
            t.innerHTML = DOMPurify.sanitize(body, {
              ALLOWED_TAGS: ['p', 'br', 'h1', 'li', 'div'],
              ALLOWED_ATTR: [],
            }).replace(/<\/?(br|p|div|li)>/g, '\n')
            body = t.content.textContent
          }
          set({ title: file.name.replace(/\.[^.]+$/, ''), body, type: 'note', id: id() })
        }}
      />
      {o && (
        <div className="fields">
          <Field label="标题" value={o.title} onChange={(e) => set({ ...o, title: e.target.value })} />
          <textarea rows={10} value={o.body} onChange={(e) => set({ ...o, body: e.target.value })} />
          <Button
            kind="primary"
            onClick={async () => {
              if (await save(o)) {
                close()
                go(2, o.id)
              }
            }}
          >
            作为新便签保存
          </Button>
        </div>
      )}
    </Modal>
  )
}
