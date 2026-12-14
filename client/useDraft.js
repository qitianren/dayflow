import { useEffect, useState, useRef } from 'react'
import { useApp, id } from '../ui.jsx'

export function useDraft(source) {
  const { save, all, track } = useApp()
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
