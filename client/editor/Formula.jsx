import React from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Formula({ source }) {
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
