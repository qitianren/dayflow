import { day, shift, pad } from './shared.mjs'
const digits = '零一二三四五六七八九'
function numberPart(raw) {
  if (!raw) return 0
  if (/^[\d.]+$/.test(raw)) return Number(raw)
  const text = raw.replaceAll('两', '二').replaceAll('〇', '零')
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(text)) {
    const [a, b] = text.split('十')
    return (a ? digits.indexOf(a) : 1) * 10 + (b ? digits.indexOf(b) : 0)
  }
  if (text.includes('十')) return NaN
  return Number([...text].map((c) => digits.indexOf(c)).join(''))
}
const num = String.raw`(?:\d{1,3}|[零〇一二两三四五六七八九十]{1,3})`
const timePattern = new RegExp(
  String.raw`(?<![\d零〇一二两三四五六七八九十])(?:(上午|下午|晚上|早上|中午|凌晨)\s*)?(${num})\s*(?:点(?:钟|半|一刻|三刻|(?:${num})(?:分(?:钟)?)?)?|[:：]\d{1,2})(?!\d)`,
)
const durationPattern = new RegExp(
  String.raw`(?:[,，]\s*)?(?:持续\s*)?(?:(半)\s*小时|(\d{1,3}\.\d{1,2}|${num})\s*(?:个\s*)?小时(?:(?:\s*(${num})\s*分钟)|(\s*半))?|(${num})\s*分钟)`,
)
function minutes(m, period) {
  let h = numberPart(m[2])
  const suffix = m[0]
    .split(/[点:：]/)
    .at(-1)
    .replace(/[分钟]/g, '')
  const min = { 半: 30, 一刻: 15, 三刻: 45 }[suffix] ?? numberPart(suffix)
  if (h > 23 || min > 59) return NaN
  if (/下午|晚上|中午/.test(period) && h < 12 && !(period === '中午' && h >= 10)) h += 12
  if (period === '凌晨' && h === 12) h = 0
  return h * 60 + min
}
const fmt = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60)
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
  const first = title.match(timePattern)
  if (!first) return { title: title.trim(), day: date, start, end, issue }
  const rest = title.slice(first.index + first[0].length)
  // Don't interpret counts such as “整理3点建议” or “三点式” as clock times.
  if (
    !first[1] &&
    first[0].endsWith('点') &&
    (/^(建议|意见|要求|问题|说明|注意|式|原因|总结|要点)/.test(rest) ||
      (first[0] === '一点' && /[\u4e00-\u9fff]$/.test(title.slice(0, first.index))))
  )
    return { title: title.trim(), day: date, start, end, issue }
  const a = minutes(first, first[1])
  if (!Number.isFinite(a)) return { title, day: date, start, end, issue: '请检查开始时间' }
  start = fmt(a)
  let tail = rest
  const bridge = tail.match(/^\s*[-–~～—至到]\s*/)
  const next = bridge && tail.slice(bridge[0].length).match(timePattern)
  const duration = tail.match(durationPattern)
  let b
  if (next && next.index === 0) {
    b = minutes(next, next[1] || first[1])
    tail = tail.slice(bridge[0].length + next[0].length)
  } else if (duration) {
    const [, half, h, m, extra, mins] = duration
    b = a + Math.round(numberPart(h) * 60 + numberPart(m || mins) + (half || extra ? 30 : 0))
    tail = tail.replace(duration[0], '')
  }
  if (b !== undefined) {
    if (!Number.isFinite(b) || b <= a || b >= 1440) issue = '请检查结束时间，跨日安排请拆成两条'
    else end = fmt(b)
  }
  title = title.slice(0, first.index).trimEnd() + ' ' + tail.trimStart()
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
