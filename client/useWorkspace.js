import { useState, useEffect, useCallback, useRef } from 'react'
import { createConnection } from './connection.mjs'
import { download } from './download.mjs'

export function useWorkspace({ toast, onChange }) {
  const [snap, render] = useState()
  const [offline, onOffline] = useState(false)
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
        if (client.locked()) break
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

  const [client] = useState(() =>
    createConnection({
      hasEdits: () => edits.current.size > 0,
      toast,
      onOffline,
      reload: () => location.reload(),
      onSnapshot(next, previous) {
        onChange(next, previous)
        render(next)
      },
    }),
  )
  useEffect(client.subscribe, [client])
  function exportFailed(today) {
    const items = [...edits.current.values()]
      .filter((item) => item.failed)
      .map((item) => item.current.current)
    download('Dayflow-未保存内容-' + today + '.json', JSON.stringify(items, null, 2), 'application/json')
  }
  const { save, post, api, upload } = client
  return { snap, offline, save, post, api, upload, track, failed, retry, retrying, exportFailed }
}
