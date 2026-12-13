import React, { useState } from 'react'
import { comparisonRange, at, shift, timerSegments } from './shared.mjs'
import { useApp, Tabs, Button } from './ui.jsx'
function metrics([a, b], tasks, timers, of) {
  const inRange = (d) => d >= a && d <= b
  const rows = (type) => of(type).filter((x) => inRange(x.day))
  const sum = (type, k) => rows(type).reduce((n, x) => n + (+x[k] || 0), 0)
  const planned = tasks.filter(
    (t) => !t.unscheduled && !['cancelled', 'skipped'].includes(t.state) && inRange(t.day),
  )
  const moved = tasks.filter(
    (t) => !inRange(t.day) && t.moves?.some((m) => inRange(m.date) && !m.removed),
  )
  const completed = planned.filter((t) => t.state === 'done')
  const total = planned.length + moved.length
  const start = at(a),
    stop = at(shift(b, 1))
  const time = (kinds) =>
    Math.round(
      timers
        .filter((t) => kinds.includes(t.kind))
        .reduce(
          (s, t) =>
            s +
            timerSegments(t).reduce(
              (n, [x, y]) => n + Math.max(0, Math.min(y, stop) - Math.max(x, start)),
              0,
            ),
          0,
        ) / 60000,
    )
  const average = (a) => (a.length ? a.reduce((n, v) => n + v, 0) / a.length : null)
  const sleep = rows('review')
    .filter((r) => r.bed && r.wake)
    .map((r) => ((at(r.day, r.wake) - at(r.day, r.bed)) / 3600000 + 24) % 24)
    .filter(Boolean)
  const waterDays = new Set(rows('water').map((r) => r.day)).size
  return [
    ['任务完成率', total ? (100 * completed.length) / total : null, '%', '个百分点'],
    ['完成任务', completed.length, '项'],
    ['移出本期', moved.length, '项'],
    ['开发成果', completed.filter((t) => t.source === 'dev').length, '项'],
    ['专注与工作', time(['focus', 'work']), '分钟'],
    ['训练', sum('workout', 'minutes'), '分钟'],
    ['日均饮水', waterDays ? sum('water', 'ml') / waterDays : null, 'ml'],
    ['娱乐时长', time(['play']), '分钟'],
    ['娱乐支出', sum('expense', 'amount'), '元'],
    ['平均睡眠', average(sleep), '小时'],
    ['完成复盘', rows('review').filter((r) => r.finished).length, '天'],
  ]
}
const fmt = (v, u) =>
  v === null ? '—' : Number(v.toFixed(u === '元' ? 2 : 1)).toLocaleString('zh-CN') + ' ' + u
export function Insights({ from, to, period, jump }) {
  const { today, tasks, timers, of } = useApp()
  const [comparison, C] = useState('上一周期')
  const ranges = comparisonRange(from, to, today, period, comparison === '去年同期')
  if (!ranges) return <small>这个周期尚未开始。</small>
  const [a, b] = ranges.map((r) => metrics(r, tasks, timers, of))
  const links = [
    ...new Set(
      [...of('review'), ...tasks].filter((x) => x.day >= from && x.day <= ranges[0][1]).map((x) => x.day),
    ),
  ]
    .sort()
    .reverse()
  return (
    <section className="comparison">
      <div className="between wrap">
        <h3>成长对比</h3>
        {period !== '年度总结' && <Tabs items={['上一周期', '去年同期']} value={comparison} set={C} />}
      </div>
      <div className="metrics">
        <small>指标</small>
        {ranges.map(([x, y]) => (
          <small key={x}>
            {x} 至 {y}
          </small>
        ))}
        <small>变化</small>
        {a.map(([label, x, u, unit], i) => {
          const y = b[i][1],
            delta = x === null || y === null ? null : x - y
          return (
            <React.Fragment key={label}>
              <span>{label}</span>
              <b>{fmt(x, u)}</b>
              <span>{fmt(y, u)}</span>
              <span>
                {delta > 0 ? '+' : ''}
                {fmt(delta, unit || u)}
              </span>
            </React.Fragment>
          )
        })}
      </div>
      <small>
        本期截至今天。周报的去年同期按 52 周前对齐。平均值只统计有记录的日期，缺少样本显示
        —。移出本期的任务计入完成率分母。
      </small>
      {links.length > 0 && (
        <details>
          <summary>按日期查看计划与复盘 · {links.length} 天</summary>
          <div className="row wrap">
            {links.map((d) => (
              <Button key={d} onClick={() => jump(d)}>
                {d}
              </Button>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
