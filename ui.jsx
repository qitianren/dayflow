import React, { useContext, useEffect, useState, useRef } from 'react'
import {
  House,
  CalendarCheck,
  StickyNote,
  CodeXml,
  Dumbbell,
  Utensils,
  Gamepad2,
  NotebookPen,
  Settings,
  Plus,
  X,
  ChevronRight,
  Trash2,
  ChevronLeft,
  ImagePlus,
  ArrowRight,
  Check,
  FileText,
  Inbox,
  Undo2,
} from 'lucide-react'
import { day, at, shift, weekday, modules } from './shared.mjs'
// Synchronize to wall time after sleep, without rendering all nine pages on each second.
export function useClock(enabled = true, interval = 1000) {
  const [, render] = React.useReducer((n) => n + 1, 0)
  useEffect(() => {
    if (!enabled) return
    let task
    const next = () => {
      clearTimeout(task)
      if (!document.hidden || interval >= 5000)
        task = setTimeout(tick, interval - (Date.now() % interval) + 8)
    }
    const tick = () => {
      render()
      next()
    }
    next()
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(task)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [enabled, interval])
  return Date.now()
}
export const C = React.createContext({})
export const useApp = () => useContext(C)
export const pages = [
  '首页总览',
  '今日计划',
  '便签',
  '开发工作',
  '健身计划',
  '饮食计划',
  '游戏娱乐',
  '今日总结',
  '数据与设置',
]
export const icons = [
  House,
  CalendarCheck,
  StickyNote,
  CodeXml,
  Dumbbell,
  Utensils,
  Gamepad2,
  NotebookPen,
  Settings,
]
export const routes = ['home', 'plan', 'notes', 'work', 'fitness', 'food', 'games', 'review', 'settings']
export const scene = { life: 1, dev: 3, fitness: 4, food: 5, play: 6 }
export const id = () => crypto.randomUUID()
export const dateText = (d) => Number(d.slice(5, 7)) + '月' + Number(d.slice(8)) + '日  周' + weekday(d)
export const mins = (sec) =>
  Math.floor(sec / 3600)
    ? Math.floor(sec / 3600) + '小时' + Math.floor((sec % 3600) / 60) + '分'
    : Math.floor(sec / 60) + ' 分钟'
export const short = (v = '') =>
  v
    .split('\n')[0]
    .replace(/^[#\s-]+/, '')
    .slice(0, 60) || '未命名便签'
export const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0)
export function Button({ icon: Icon, children, kind = '', className = '', ...rest }) {
  return (
    <button type="button" className={'btn ' + kind + ' ' + className} {...rest}>
      {Icon && <Icon size={17} />}
      {children}
    </button>
  )
}
export function Small({ icon: Icon, title, ...rest }) {
  return (
    <button type="button" title={title} aria-label={title} className="small" {...rest}>
      <Icon size={18} />
    </button>
  )
}
export function More({ onClick, children }) {
  return (
    <button className="link" onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  )
}
export function Title({ icon: Icon, children, color = 'blue', right }) {
  return (
    <div className="section-head">
      {Icon && (
        <span className={'symbol ' + color}>
          <Icon size={19} />
        </span>
      )}
      <h3>{children}</h3>
      <div className="spacer" />
      {right}
    </div>
  )
}
export function Page({ name, sub, actions, children }) {
  return (
    <div className="page">
      <div className="between pageHead">
        <div>
          <h1>{name}</h1>
          {sub && <p>{sub}</p>}
        </div>
        <div className="row wrap">{actions}</div>
      </div>
      {children}
    </div>
  )
}
export function Tabs({ items, value, set }) {
  return (
    <div className="tabs">
      {items.map((s) => (
        <button type="button" key={s} className={value === s ? 'on' : ''} onClick={() => set(s)}>
          {s}
        </button>
      ))}
    </div>
  )
}
export function Bar({ value, total, color }) {
  return (
    <div className="track">
      <div style={{ width: Math.min(100, pct(value, total)) + '%', background: color }} />
    </div>
  )
}
export function Field({ label, children, ...rest }) {
  return (
    <label className="field">
      {label && <span>{label}</span>}
      {children || <input {...rest} />}
    </label>
  )
}
export function Select({ options, ...rest }) {
  return (
    <select {...rest}>
      {Object.entries(options).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </select>
  )
}
export function DateNav({ date, set }) {
  return (
    <div className="row dates">
      <Small title="前一天" icon={ChevronLeft} onClick={() => set(shift(date, -1))} />
      <input
        type="date"
        aria-label="日期"
        value={date}
        onChange={(e) => e.target.value && set(e.target.value)}
      />
      <Small title="后一天" icon={ChevronRight} onClick={() => set(shift(date, 1))} />
      <Button onClick={() => set(day())}>今天</Button>
    </div>
  )
}
export function Empty({ title, desc, action, icon: Icon = Inbox }) {
  return (
    <div className="empty">
      <div className="emptyIcon">
        <Icon size={31} />
      </div>
      <b>{title}</b>
      {desc && <small>{desc}</small>}
      {action}
    </div>
  )
}
export function Modal({ name, close, children, wide = false, side = false }) {
  const container = useRef()
  useEffect(() => {
    const panel = container.current
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])
  useEffect(() => {
    const h = (e) => {
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
      if (e.key === 'Tab') {
        const entries = [
          ...container.current.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),a[href],select:not(:disabled),summary,[tabindex="0"]',
          ),
        ].filter((el) => el.getClientRects().length)
        const i = entries.indexOf(document.activeElement)
        if (entries.length && (i < 0 || (e.shiftKey ? i === 0 : i === entries.length - 1))) {
          e.preventDefault()
          ;(e.shiftKey ? entries.at(-1) : entries[0]).focus()
        }
      }
      if (e.ctrlKey && e.key === 'Enter' && e.target.form && !e.target.closest('.capture')) {
        const form = e.target.form
        if (
          form.closest('.modal') === container.current &&
          form.querySelector('button:not([type]),button[type="submit"]')
        ) {
          e.preventDefault()
          form.requestSubmit()
        }
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [close])
  return (
    <div
      className={'shade ' + (side ? 'side' : '')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={container}
        tabIndex={-1}
        aria-modal="true"
        role="dialog"
        aria-label={name}
        className={'modal ' + (wide ? 'wide' : '')}
      >
        <div className="between">
          <h2>{name}</h2>
          <Small title="关闭" icon={X} onClick={close} />
        </div>
        {children}
      </section>
    </div>
  )
}
export function Form({
  name,
  inputs,
  initial = {},
  onSave,
  close,
  children,
  submit = '保存',
  remove,
  side,
}) {
  const [obj, set] = useState(initial),
    [busy, wait] = useState(false)
  async function done(e) {
    e.preventDefault()
    if (busy) return
    wait(true)
    try {
      if ((await onSave(obj)) !== false) close()
    } finally {
      wait(false)
    }
  }
  return (
    <Modal name={name} close={close} side={side}>
      <form onSubmit={done}>
        <div className="fields">
          {inputs.filter(Boolean).map(([key, label, type = 'text', opt, required = false], i) => {
            const props = {
              value: obj[key] ?? '',
              required,
              autoFocus: i === 0,
              onChange: (e) =>
                set((o) => ({
                  ...o,
                  [key]: type === 'number' && e.target.value !== '' ? +e.target.value : e.target.value,
                })),
            }
            return (
              <Field label={label} key={key}>
                {type === 'textarea' ? (
                  <textarea {...props} rows={4} />
                ) : type === 'select' ? (
                  <Select options={opt} {...props} />
                ) : (
                  <input
                    {...props}
                    type={type}
                    {...(type === 'number' ? { min: 0, step: 'any' } : {})}
                    {...opt}
                  />
                )}
              </Field>
            )
          })}
        </div>
        {typeof children === 'function' ? children(obj, set) : children}
        <div className="actions">
          {remove && (
            <Button kind="danger" icon={Trash2} onClick={remove}>
              删除
            </Button>
          )}
          <div className="spacer" />
          <Button onClick={close}>取消</Button>
          <button className="btn primary" disabled={busy}>
            {busy ? '保存中…' : submit}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function useEdit() {
  const { open, close, save, trash } = useApp()
  return (type, name, inputs, initial = {}, format = (x) => x, opts = {}) =>
    open(
      <Form
        {...{ name, inputs, initial, close }}
        onSave={async (x) => {
          const v = await format(x)
          if (!v) return false
          return save({ id: id(), title: name, type, ...v })
        }}
        remove={
          initial.rev
            ? async () => {
                if (await trash(initial)) close()
              }
            : null
        }
        {...opts}
      />,
    )
}
export function Gallery({ images = [], set }) {
  const { upload } = useApp()
  const light = useRef(),
    [image, view] = useState()
  return (
    <div className="gallery">
      <dialog
        className="imageDialog"
        ref={light}
        onClick={() => light.current.close()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {image && <img alt="图片预览" className="fullpic" src={image} />}
      </dialog>
      {images.map((img, i) => (
        <div key={i}>
          <img
            src={'/files/' + img}
            alt={'图片 ' + (i + 1)}
            onClick={() => {
              view('/files/' + img)
              light.current.showModal()
            }}
          />
          {set && (
            <button type="button" onClick={() => set(images.filter((_, j) => j !== i))}>
              <X size={13} />
            </button>
          )}
        </div>
      ))}
      {set && (
        <label className="btn">
          <ImagePlus size={16} />
          添加图片
          <input
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={async (e) => {
              const img = await upload(e.target.files[0])
              if (img) set([...images, img])
            }}
          />
        </label>
      )}
    </div>
  )
}
export function Confirm({ message, name = '确认操作', ok = '确定', action }) {
  const { close } = useApp()
  return (
    <Modal name={name} close={close}>
      <p className="explain">{message}</p>
      <div className="actions">
        <Button onClick={close}>取消</Button>
        <Button
          kind="primary"
          onClick={async () => {
            if ((await action()) !== false) close()
          }}
        >
          {ok}
        </Button>
      </div>
    </Modal>
  )
}
export function Chart({ values, labels }) {
  const max = Math.max(1, ...values.filter(Number.isFinite))
  return (
    <div className="bars">
      {values.map((v, i) => (
        <div key={i}>
          <small>{v ?? '–'}</small>
          <i style={{ height: (v ? (v / max) * 85 : 2) + 'px', opacity: v ? 1 : 0.25 }} />
          <span>{labels[i]}</span>
        </div>
      ))}
    </div>
  )
}
export function Step({ name, value, hint, icon: Icon, color = 'blue' }) {
  return (
    <section className="card metric">
      <div className="row">
        {Icon && (
          <span className={'symbol ' + color}>
            <Icon size={18} />
          </span>
        )}
        {name}
      </div>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </section>
  )
}
export const titleField = ['title', '名称', 'text', { maxLength: 240 }, true]
export const dayField = ['day', '日期', 'date', {}, true]
export const descField = ['desc', '备注', 'textarea']
export function weekDays(d) {
  return Array.from({ length: 7 }, (_, i) => shift(d, i - ((new Date(at(d)).getDay() + 6) % 7)))
}
