// Offsets refer to the original source including CRLF and blank separators.
export function noteBlocks(text) {
  const parts = []
  const lines = text.split('\n')
  let pos = 0,
    group = null,
    fence = null
  for (const line of lines) {
    const s = line.trimEnd(),
      end = pos + line.length - (line.endsWith('\r') ? 1 : 0)
    if (fence) {
      parts.at(-1).end = end
      if (fence === '$$' ? s.endsWith(fence) : s.startsWith(fence) && !s.slice(fence.length).trim())
        fence = null
    } else if (!s) group = null
    else {
      const mark = s.match(/^(\x60{3,}|~{3,}|\$\$)/)?.[1]
      const kind = mark
        ? 'fence'
        : /^#{1,6}\s|^---$/.test(s)
          ? 'heading'
          : s.startsWith('|')
            ? 'table'
            : /^(?:[-+*]|\d+[.)])\s/.test(s)
              ? 'list'
              : s.startsWith('>')
                ? 'quote'
                : 'text'
      if (group === kind || (group === 'list' && /^\s/.test(s))) parts.at(-1).end = end
      else parts.push({ start: pos, end, kind })
      if (mark && !(mark === '$$' && s.length > 2 && s.endsWith(mark))) fence = mark
      group = mark || kind === 'heading' ? null : kind
    }
    pos += line.length + 1
  }
  return parts.map((p) => ({ ...p, body: text.slice(p.start, p.end) }))
}
export function moveBlock(text, from, to) {
  const original = noteBlocks(text)
  if (!original[from] || !original[to] || from === to) return text
  const reordered = [...original]
  reordered.splice(to, 0, ...reordered.splice(from, 1))
  let pos = 0,
    result = ''
  for (const [i, block] of original.entries()) {
    const gap = text.slice(pos, block.start)
    result += gap + reordered[i].body
    pos = block.end
  }
  return result + text.slice(pos)
}
// Keep the original spelling of untouched paragraphs after a rich-text edit.
export function retainSource(source, normalized, edited) {
  if (edited === normalized) return source
  if (source === normalized) return edited
  const before = noteBlocks(source),
    converted = noteBlocks(normalized),
    after = noteBlocks(edited)
  if (before.length !== converted.length) return edited
  let pos = 0,
    result = ''
  const mapping = new Map()
  converted.forEach((b, i) => mapping.set(b.body, mapping.has(b.body) ? null : before[i].body))
  for (const b of after) {
    result += edited.slice(pos, b.start) + (mapping.get(b.body) ?? b.body)
    pos = b.end
  }
  return result + edited.slice(pos)
}
