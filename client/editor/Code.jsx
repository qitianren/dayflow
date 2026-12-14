import React from 'react'
import hljs from 'highlight.js/lib/common'

export default function Code({ source, lang }) {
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
