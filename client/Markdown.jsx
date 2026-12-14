import React from 'react'
import { useApp } from '../ui.jsx'
import { Code, Formula } from './editor/optional.jsx'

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
