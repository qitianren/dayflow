import { day, shift, pad } from './shared.mjs'
export function parsePlan(input, date, today = day()) {
  let title = input.trim(),
    start = '',
    end = '',
    issue = ''
  const when = title.match(/今天|明天|后天/)
  if (when) {
    date = shift(today, ['今天', '明天', '后天'].indexOf(when[0]))
    title = title.replace(when[0], '')
  }
  const time =
    /(?<!\d)(上午|下午|晚上|早上|中午|凌晨)?\s*(\d{1,2})(?:点(半|\d{1,2}分?)?|[:：](\d{1,2}))(?!\d)/
  const toMinutes = (m, period) => {
    let h = +m[2],
      min = m[3] === '半' ? 30 : parseInt(m[3] || m[4] || '0', 10)
    if (h > 23 || min > 59) return NaN
    if (/下午|晚上|中午/.test(period) && h < 12 && !(period === '中午' && h >= 10)) h += 12
    if (period === '凌晨' && h === 12) h = 0
    return h * 60 + min
  }
  const fmt = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60)
  const first = title.match(time)
  if (first) {
    const a = toMinutes(first, first[1])
    if (!Number.isFinite(a)) issue = '请检查开始时间'
    else {
      start = fmt(a)
      let tail = title.slice(first.index + first[0].length)
      const bridge = tail.match(/^\s*[-~～—至到]\s*/)
      const next = bridge && tail.slice(bridge[0].length).match(time)
      const duration = tail.match(/[,，]?\s*(?:持续)?(\d+(?:\.\d+)?)\s*(小时|分钟)/)
      let b
      if (next && next.index === 0) {
        b = toMinutes(next, next[1] || first[1])
        tail = tail.slice(bridge[0].length + next[0].length)
      } else if (duration) {
        b = a + Math.round(+duration[1] * (duration[2] === '小时' ? 60 : 1))
        tail = tail.replace(duration[0], '')
      }
      if (b !== undefined) {
        if (!Number.isFinite(b) || b <= a || b >= 1440) issue = '请检查结束时间，跨日安排请拆成两条'
        else end = fmt(b)
      }
      title = title.slice(0, first.index) + ' ' + tail
    }
  }
  return { title: title.trim(), day: date, start, end, issue }
}
const sections = {
  note: 2,
  task: 1,
  project: 3,
  log: 3,
  material: 3,
  workout: 4,
  measurement: 4,
  meal: 5,
  food: 5,
  recipe: 5,
  game: 6,
  media: 6,
  review: 7,
}
export function searchIndex(rows) {
  return rows
    .filter((r) => sections[r.type] && !r.deleted && !r.archived)
    .map((r) => {
      const detail = [
        r.body,
        r.desc,
        r.tag,
        r.gain,
        r.improve,
        r.tomorrow,
        r.folder,
        ...(Array.isArray(r.checks) ? r.checks : []).map((c) => c?.s),
      ]
        .filter((x) => typeof x === 'string' && x.trim())
        .join(' · ')
        .replace(/\s+/g, ' ')
      const title = r.title || '未命名便签'
      return {
        r,
        area: sections[r.type],
        date: r.day || day(r.updated),
        title,
        detail: detail === title ? '' : detail,
        key: title.toLowerCase(),
        text: (detail + ' ' + (r.day || '')).toLowerCase(),
      }
    })
}
export function matches(index, terms, area, date) {
  const found = []
  for (const x of index) {
    if ((area && x.area !== +area) || (date && x.date !== date)) continue
    let score = 0,
      hit = true,
      at = Infinity
    for (const word of terms) {
      const pos = x.key.indexOf(word)
      if (pos >= 0) score += x.key === word ? 8 : pos === 0 ? 5 : 3
      else {
        const offset = x.text.indexOf(word)
        if (offset < 0) {
          hit = false
          break
        }
        at = Math.min(at, offset)
      }
    }
    if (!hit) continue
    if (terms.length && terms.every((word) => x.key.includes(word))) score += terms.length * 5
    const pos = Number.isFinite(at) ? Math.max(0, at - 18) : 0
    found.push({ x, score, snippet: (pos ? '…' : '') + x.detail.slice(pos, pos + 105) })
  }
  return found.sort((a, b) => b.score - a.score || b.x.r.updated - a.x.r.updated)
}
