import React, { useEffect, useState, useRef } from 'react'
import { useApp } from '../../ui.jsx'
import { retainSource } from '../../blocks.mjs'
import Editor from '@toast-ui/editor'
import '@toast-ui/editor/dist/toastui-editor.css'
import '@toast-ui/editor/dist/i18n/zh-cn'
import DOMPurify from 'dompurify'
export default function Rich({ value, onChange }) {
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
