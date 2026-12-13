import React, { useState, useEffect } from 'react'
import {
  Plus,
  CalendarDays,
  CalendarCheck,
  CalendarClock,
  ListChecks,
  NotebookPen,
  Check,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChartNoAxesCombined,
  Timer,
  Sun,
  CloudSun,
  Moon,
  Sunset,
  Flame,
  Smile,
  Target,
  LayoutGrid,
  ClipboardCheck,
  ListTodo,
  Heart,
} from 'lucide-react'
import {
  useApp,
  useClock,
  weekDays,
  Button,
  Chart,
  icons,
  Small,
  More,
  id,
  Modal,
  Title,
  pages,
  Bar,
  mins,
  dateText,
  pct,
} from './ui.jsx'
import { clock, day, shift, at, weekday, durationOn, pad } from './shared.mjs'
import { scenery } from './Art.jsx'
import { Tasks, Focus, done } from './plans.jsx'
import { QuickNote } from './notes.jsx'

function BannerTime({ seconds }) {
  const time = new Date(useClock(true, seconds ? 1000 : 60000))
  return (
    <>
      {clock(time)}
      {seconds && <span>:{pad(time.getSeconds())}</span>}
    </>
  )
}
function Blank({ add, selected }) {
  return (
    <div className="firstTask">
      <svg width="132" height="101" viewBox="0 0 144 110" fill="none" aria-hidden="true">
        <ellipse cx="71" cy="96" rx="55" ry="7" fill="#89adf4" opacity=".14" />
        <circle cx="72" cy="55" r="49" fill="#6ba6ff" opacity=".10" />
        <path
          d="M14 38l3 6 6 2-6 2-3 6-2-6-6-2 6-2zM123 14l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"
          fill="#81b2ff"
        />
        <g transform="rotate(-8 67 55)">
          <rect x="36" y="17" width="66" height="79" rx="9" fill="#74a4fe" />
          <rect x="41" y="22" width="56" height="68" rx="6" fill="#f8fbff" />
          <rect x="55" y="12" width="28" height="15" rx="5" fill="#386deb" />
          {[39, 56, 73].map((y) => (
            <g key={y}>
              <rect x="49" y={y} width="8" height="8" rx="2" fill="#a3c5ff" />
              <rect x="63" y={y + 2} width={y === 56 ? 19 : 26} height="4" rx="2" fill="#c4daff" />
            </g>
          ))}
        </g>
        <circle cx="100" cy="78" r="19" fill="#4078f8" stroke="#ecf3ff" strokeWidth="4" />
        <path
          d="M92 78l5 5 10-11"
          stroke="#fff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <b>{selected ? '今天' : '这天'}还没有安排</b>
      <p>点击下方按钮，或按 Alt + N 快速记录。</p>
      <Button icon={Plus} kind="light" onClick={add}>
        添加计划
      </Button>
    </div>
  )
}
export function Home() {
  const { wall, prefs, go, today, timers, on, now, task, of, review, open, close, save, configure } =
    useApp()
  const [show, set] = useState(false),
    [view, V] = useState('时间轴'),
    [date, D] = useState(today)
  useEffect(() => D(today), [today])
  useEffect(() => set(false), [date])
  const order = prefs.summaryOrder || [0, 1, 2, 3]
  const list = on(date),
    finished = list.filter(done),
    active = list.filter((t) => !done(t)),
    all = on(today),
    remaining = all.filter((t) => !done(t))
  const time = new Date(now),
    hour = time.getHours(),
    greeting =
      hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好',
    Weather = hour < 6 || hour >= 18 ? Moon : hour >= 16 ? Sunset : Sun
  const total = timers
    .filter((t) => t.kind === 'focus')
    .reduce((a, t) => a + durationOn(t, today, now), 0)
  const mood = review(today)?.mood
  const meals = of('meal').filter((m) => m.day === today)
  const workouts = of('workout').filter((m) => m.day === today)
  const games = of('game').filter((g) => g.status === '在玩')
  const statuses = [
    [
      of('project')[0]?.title || '暂无项目',
      remaining.filter((t) => t.source === 'dev').length + ' 项开发任务待完成',
      'blue',
    ],
    [
      workouts.length
        ? workouts.reduce((a, w) => a + Number(w.minutes), 0) + ' 分钟'
        : remaining.find((t) => t.source === 'fitness')?.title || '今日未训练',
      workouts.length + ' 次训练已记录',
      'green',
    ],
    [
      Math.round(meals.reduce((a, m) => a + Number(m.kcal || 0), 0)) + ' 千卡',
      '今日饮水 ' +
        of('water')
          .filter((w) => w.day === today)
          .reduce((s, w) => s + w.ml, 0) +
        ' ml',
      'orange',
    ],
    [
      games[0]?.title || '暂无在玩游戏',
      mins(timers.filter((t) => t.kind === 'play').reduce((a, t) => a + durationOn(t, today, now), 0)) +
        ' · 今日娱乐',
      'purple',
    ],
  ]
  const dates = Array.from({ length: 7 }, (_, i) => shift(today, i - 6))
  const core = list.filter((t) => t.core)
  const editMood = () =>
    open(
      <Modal name="今天感觉怎么样？" close={close}>
        <div className="moods">
          {['愉快', '平静', '期待', '疲惫', '低落'].map((s, i) => (
            <button
              key={s}
              onClick={async () => {
                if (
                  await save({
                    type: 'review',
                    id: 'review-' + today,
                    day: today,
                    title: today + ' 复盘',
                    ...review(today),
                    mood: s,
                  })
                )
                  close()
              }}
            >
              <span>{['😊', '😌', '🤩', '🥱', '😔'][i]}</span>
              {s}
            </button>
          ))}
        </div>
      </Modal>,
    )
  const shortcuts = [
    ['新增工作项', () => task({ source: 'dev', projectId: of('project')[0]?.id })],
    ['记录训练', () => go(4, 'new')],
    [
      '＋ 250 ml',
      () =>
        save({ id: id(), title: '饮水', type: 'water', day: today, ml: 250 }, '首页已记录饮水 250 ml'),
    ],
    ['游戏任务', () => go(6, 'tasks')],
  ]
  const summaries = order
    .filter((j) => !prefs.hidden?.includes(j))
    .map((j) => {
      const [v, k, color] = statuses[j]
      return (
        <section key={j} className={'card summary ' + color}>
          <button className="summaryMain" onClick={() => go(j + 3)}>
            <Title icon={icons[j + 3]} color={color} right={<ChevronRight size={17} />}>
              {pages[j + 3]}
            </Title>
            <b>{v}</b>
          </button>
          <div className="between wrap">
            <small>{k}</small>
            <button className="link" onClick={shortcuts[j][1]}>
              {shortcuts[j][0]}
            </button>
          </div>
        </section>
      )
    })
  const selectedWeek = weekDays(date)
  const inProgress = active.find(
    (t) =>
      t.state === 'doing' ||
      (date === today && t.start && t.end && t.start <= clock(time) && clock(time) < t.end),
  )
  const next = inProgress || active.find((t) => t.start && (date !== today || t.start > clock(time)))
  const plan = (
    <section className="card homePlan">
      <Title
        icon={CalendarCheck}
        right={
          <div className="row">
            <div className="seg">
              {['时间轴', '清单'].map((x) => (
                <button key={x} className={view === x ? 'on' : ''} onClick={() => V(x)}>
                  {x}
                </button>
              ))}
            </div>
            <Small icon={Plus} title="新增计划" onClick={() => task({ day: date })} />
          </div>
        }
      >
        今日计划
      </Title>
      <div className="between planInfo">
        <div className="row">
          <Small title="前一天" icon={ChevronLeft} onClick={() => D(shift(date, -1))} />
          <button title="回到今天" onClick={() => D(today)}>
            {date === today ? '今天' : dateText(date)}
          </button>
          <Small title="后一天" icon={ChevronRight} onClick={() => D(shift(date, 1))} />
        </div>
        <small>
          已完成{' '}
          <b>
            {finished.length} / {list.length}
          </b>
        </small>
      </div>
      <Bar value={finished.length} total={list.length} />
      <div className="weekStrip" aria-label="本周安排">
        {selectedWeek.map((d) => {
          const items = on(d),
            pending = items.filter((x) => !done(x)).length
          return (
            <button
              key={d}
              aria-pressed={d === date}
              aria-label={d + '，待完成 ' + pending + ' 项'}
              title={dateText(d) + ' · 共 ' + items.length + ' 项'}
              onClick={() => D(d)}
            >
              <span>{d === today ? '今' : weekday(d)}</span>
              <b>{+d.slice(-2)}</b>
              <i className={pending ? 'pending' : items.length ? 'complete' : ''} />
            </button>
          )
        })}
      </div>
      {core.length > 0 && (
        <div className="core">
          <Target size={17} />
          核心目标　
          {core.map((t) => (
            <button key={t.id} onClick={() => task(t)}>
              {t.title}
            </button>
          ))}
        </div>
      )}
      {!list.length ? (
        <Blank selected={date === today} add={() => task({ day: date })} />
      ) : (
        <div key={date} className={'homeItems ' + (view === '时间轴' ? 'timeView' : 'simpleList')}>
          <Tasks
            list={active}
            compact
            timeline={view === '时间轴'}
            highlight={date === today ? next?.id : null}
          />
          {!active.length && (
            <div className="achieved">
              <Check size={21} />
              {date === today ? '今天' : '当天'}的安排全部完成了
            </div>
          )}
          {finished.length > 0 && (
            <button aria-expanded={show} className="expand" onClick={() => set(!show)}>
              <ChevronDown size={15} />
              已完成 {finished.length} 项
            </button>
          )}
          {show && <Tasks list={finished} compact />}
        </div>
      )}
      <div className="between planBottom">
        <Button icon={Plus} kind="bare" onClick={() => task({ day: date })}>
          快速添加计划
        </Button>
        <More onClick={() => go(1, date)}>查看全部</More>
      </div>
    </section>
  )
  const daily = (
    <section className="card">
      <Title icon={NotebookPen} color="blue" right={<More onClick={() => go(7)}>查看</More>}>
        今日总结
      </Title>
      <h2>{review(today)?.finished ? '已复盘' : '等待复盘'}</h2>
      <small>每日 {prefs.reviewAt} 提醒复盘</small>
    </section>
  )
  const habit = (
    <section className="card">
      <Title icon={Flame} color="orange" right={<More onClick={() => go(1, 'habit')}>打卡</More>}>
        习惯打卡
      </Title>
      <h2>{of('habit').length} 项习惯</h2>
      <small>查看本周打卡矩阵</small>
    </section>
  )
  const grid = [
    plan,
    <QuickNote />,
    <Focus mini />,
    ...[0, 1, 2, 3].map((i) => summaries.find((x) => x.key === String(i))),
    daily,
    habit,
    <Trends />,
  ]
  const [layoutEdit, E] = useState(false)
  const [positions, P] = useState(prefs.bannerPositions || {})
  const dragging = React.useRef()
  useEffect(() => {
    if (!layoutEdit) P(prefs.bannerPositions || {})
  }, [layoutEdit, prefs.bannerPositions])
  function movable(name) {
    const xy = positions[name]
    const style = Array.isArray(xy)
      ? {
          left: xy[0] + '%',
          top: xy[1] + '%',
          right: 'auto',
          bottom: 'auto',
          transform: 'translate(-' + xy[0] + '%, -' + xy[1] + '%)',
        }
      : {}
    if (!layoutEdit) return { style }
    return {
      style,
      'data-move': name,
      onClickCapture: (e) => {
        e.preventDefault()
        e.stopPropagation()
      },
      onPointerDown: (e) => {
        if (e.button !== 0) return
        const el = e.currentTarget,
          r = el.getBoundingClientRect()
        el.setPointerCapture(e.pointerId)
        dragging.current = { name, dx: e.clientX - r.left, dy: e.clientY - r.top }
      },
      onPointerMove: (e) => {
        const move = dragging.current
        if (move?.name !== name || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const el = e.currentTarget,
          parent = el.parentElement,
          r = parent.getBoundingClientRect()
        const pct = (val, space) =>
          Math.max(0, Math.min(100, Math.round((100 * val) / Math.max(1, space))))
        P({
          ...positions,
          [name]: [
            pct(e.clientX - r.left - move.dx, parent.clientWidth - el.offsetWidth),
            pct(e.clientY - r.top - move.dy, parent.clientHeight - el.offsetHeight),
          ],
        })
      },
      onLostPointerCapture: () => {
        dragging.current = null
      },
    }
  }
  const custom = prefs.layout === 'grid'
  const setup = (
    <Button kind="bare" icon={LayoutGrid} onClick={() => E(!layoutEdit)}>
      {layoutEdit ? '退出编辑' : '编辑首页'}
    </Button>
  )
  return (
    <div className={'home layout-' + (prefs.layout || 'default')}>
      <div
        className={
          'hero ' +
          (wall ? 'personal' : '') +
          (prefs.background === 'clean' ? ' cleanHero' : '') +
          (prefs.greetSide === 'right' ? ' swapGreet' : '')
        }
        style={{
          height: prefs.bannerHeight ? Math.max(185, Math.min(450, prefs.bannerHeight)) : undefined,
        }}
      >
        {wall ? <img className="landscape" alt="" src={'/files/' + wall} /> : scenery}
        {!prefs.still && prefs.weatherFx && <Atmosphere fx={prefs.weatherFx} month={time.getMonth()} />}
        <div className="greet" {...movable('greeting')}>
          <div className="row">
            <h1>
              {greeting}
              {prefs.name ? '，' + prefs.name : '！'}
            </h1>
            <Weather size={27} className="sun" />
          </div>
          <div className="heroDate">
            {time.getFullYear()}年{dateText(today).replace('周', '星期')}
          </div>
          <p>{prefs.quote || '保持热爱，奔赴山海。'}</p>
        </div>
        <button
          className="heroClock"
          {...movable('clock')}
          hidden={prefs.clockStyle === 'hide'}
          onClick={() => go(1)}
        >
          <BannerTime seconds={prefs.clockStyle !== 'minute'} />
        </button>
        <div
          className="heroStats"
          {...movable('stats')}
          style={{ ...movable('stats').style, display: prefs.noStats ? 'none' : undefined }}
        >
          {[
            [
              CalendarCheck,
              '今日进度',
              all.length ? pct(all.length - remaining.length, all.length) + '%' : '—',
              () => go(1),
            ],
            [Timer, '专注时长', mins(total), () => go(1)],
            [ListTodo, '剩余任务', remaining.length + ' 项', () => go(1)],
            [Smile, '今日心情', mood || '记录心情', editMood],
          ].map(([Ic, s, v, cb]) => (
            <button key={s} onClick={cb}>
              <Ic size={17} />
              <span>{s}</span>
              <b>{v}</b>
            </button>
          ))}
        </div>
      </div>
      {layoutEdit && (
        <div className="between">
          <small>拖动问候区、时钟或数据条调整位置，点击「保存布局」生效。</small>
          <Button onClick={() => P({})}>重置横幅位置</Button>
        </div>
      )}
      {layoutEdit || custom ? (
        <Widgets {...{ grid, setup, layoutEdit, E, positions }} />
      ) : (
        <>
          <div className="homeGrid">
            {plan}
            <div className="stack homeStack">
              <QuickNote />
              {!prefs.hideFocus && <Focus mini />}
            </div>
          </div>
          <div className="between summaryHeading">
            <h2>重要摘要</h2>
            <div className="row">
              {setup}
              <button className="link" onClick={() => go(7)}>
                今日总结 <ChevronRight size={15} />
              </button>
            </div>
          </div>
          <div
            className="summaries"
            style={{ gridTemplateColumns: 'repeat(' + Math.max(1, summaries.length) + ',minmax(0,1fr))' }}
          >
            {summaries}
          </div>
          <div className="moreGrid">
            {daily}
            {habit}
            <Trends />
          </div>
        </>
      )}
    </div>
  )
}
function Trends({ expanded = false, initial = 0 }) {
  const { on, of, timers, today, open, close, go } = useApp()
  const [index, choose] = useState(initial),
    [span, days] = useState(7)
  const data = Array.from({ length: span }, (_, j) => shift(today, j - span + 1))
  const metrics = [
    ['任务完成率', '%', (d) => (on(d).length ? pct(on(d).filter(done).length, on(d).length) : null)],
    [
      '专注',
      '分钟',
      (d) =>
        Math.floor(
          timers.filter((t) => t.kind === 'focus').reduce((s, t) => s + durationOn(t, d), 0) / 60,
        ) || null,
    ],
    [
      '开发',
      '分钟',
      (d) =>
        Math.floor(
          timers
            .filter((t) => t.kind === 'work' || (t.kind === 'focus' && t.projectId))
            .reduce((s, t) => s + durationOn(t, d), 0) / 60,
        ) || null,
    ],
    [
      '训练',
      '分钟',
      (d) =>
        of('workout')
          .filter((w) => w.day === d)
          .reduce((s, w) => s + Number(w.minutes), 0) || null,
    ],
    [
      '饮水',
      'ml',
      (d) =>
        of('water')
          .filter((w) => w.day === d)
          .reduce((s, w) => s + w.ml, 0) || null,
    ],
    [
      '游戏',
      '分钟',
      (d) =>
        Math.floor(
          timers.filter((t) => t.kind === 'play').reduce((s, t) => s + durationOn(t, d), 0) / 60,
        ) || null,
    ],
  ]
  const values = data.map(metrics[index][2])
  const max = index === 0 ? 100 : Math.max(1, ...values)
  const w = span === 7 ? 375 : 720,
    h = expanded ? 155 : 78
  const x = (i) => 23 + ((w - 46) * i) / (span - 1),
    y = (v) => h + 15 - (v / max) * h
  const links = values
    .map((v, i) => (v === null ? '' : (i && values[i - 1] !== null ? 'L' : 'M') + x(i) + ' ' + y(v)))
    .join(' ')
  return (
    <section className="card trends">
      <Title
        icon={ChartNoAxesCombined}
        color="green"
        right={
          expanded ? (
            <div className="seg">
              {[7, 30].map((n) => (
                <button key={n} className={span === n ? 'on' : ''} onClick={() => days(n)}>
                  {n} 天
                </button>
              ))}
            </div>
          ) : (
            <Small
              title="展开数据分析"
              icon={LayoutGrid}
              onClick={() =>
                open(
                  <Modal name="个人数据分析" wide close={close}>
                    <Trends expanded initial={index} />
                  </Modal>,
                )
              }
            />
          )
        }
      >
        数据趋势
      </Title>
      <div className="row labels">
        {metrics.map(([s], i) => (
          <button key={s} className={index === i ? 'link' : ''} onClick={() => choose(i)}>
            {s}
          </button>
        ))}
        <small>{metrics[index][1]}</small>
      </div>
      <svg
        className="trendGraph"
        viewBox={'0 -8 ' + w + ' ' + (h + 54)}
        role="img"
        aria-label={metrics[index][0]}
      >
        {[0, 0.5, 1].map((n) => (
          <line
            key={n}
            x1="12"
            x2={w - 12}
            y1={y(n * max)}
            y2={y(n * max)}
            stroke="var(--line)"
            strokeDasharray="4 4"
          />
        ))}
        <path d={links} stroke="var(--brand)" strokeWidth="2.6" fill="none" strokeLinejoin="round" />
        {values.map((v, i) => (
          <g key={i} style={{ cursor: 'pointer' }} onClick={() => go(7, data[i])}>
            <title>
              {data[i]}　{v === null ? '无记录' : v + metrics[index][1]}
            </title>
            {v !== null && (
              <circle
                cx={x(i)}
                cy={y(v)}
                r="4"
                strokeWidth="2"
                stroke="var(--brand)"
                fill="var(--surface)"
              />
            )}
            {span === 7 && (
              <text x={x(i)} y={y(v) - 9} textAnchor="middle">
                {v ?? '–'}
              </text>
            )}
            {(span === 7 || i % 4 === 0) && (
              <text x={x(i)} y={h + 37} textAnchor="middle">
                {span === 7 ? '周' + weekday(data[i]) : data[i].slice(5)}
              </text>
            )}
          </g>
        ))}
      </svg>
      {expanded && (
        <div className="dataTable">
          <div className="result">
            <b>日期</b>
            {metrics.map(([name, unit]) => (
              <small key={name}>
                {name} ({unit})
              </small>
            ))}
          </div>
          {data
            .slice()
            .reverse()
            .map((d) => (
              <div className="result" key={d}>
                <span>{d}</span>
                {metrics.map(([name, unit, fn]) => (
                  <span key={name}>{fn(d) ?? '—'}</span>
                ))}
              </div>
            ))}
        </div>
      )}
    </section>
  )
}

function Atmosphere({ fx, month }) {
  const kind =
    fx === 'season'
      ? [
          'snow',
          'snow',
          'cloud',
          'cloud',
          'cloud',
          'star',
          'star',
          'star',
          'leaf',
          'leaf',
          'leaf',
          'snow',
        ][month]
      : fx
  return (
    <div aria-hidden className={'air ' + kind}>
      {Array.from({ length: kind === 'cloud' ? 5 : 32 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((7 + i * 47) % 99) + '%',
            top: ((i * 23) % 100) + '%',
            animationDelay: -(i * 1.3) + 's',
            animationDuration: (kind === 'cloud' ? 25 : kind === 'star' ? 3 : 7) + (i % 6) + 's',
          }}
        />
      ))}
    </div>
  )
}
function Widgets({ grid, setup, layoutEdit, E, positions }) {
  const { prefs, configure } = useApp()
  const mode = prefs.boardName || '综合'
  const [name, N] = useState(mode),
    [items, I] = useState(prefs.boards?.[mode] || defaultsFor(mode))
  function defaultsFor(n) {
    const widths = [8, 4, 4, 4, 4, 4, 4, 4, 4, 8]
    const order =
      {
        工作: [0, 3, 2, 1, 9, 7, 8, 4, 5, 6],
        生活: [0, 1, 4, 5, 8, 7, 9, 3, 6, 2],
        娱乐: [6, 0, 1, 7, 9, 2, 8, 3, 4, 5],
      }[n] || widths.map((_, i) => i)
    return order.map((i) => ({ i, width: widths[i], hidden: n !== '综合' && order.indexOf(i) > 5 }))
  }
  const labels = ['计划', '备忘', '专注', '开发', '健身', '饮食', '游戏', '复盘', '习惯', '趋势']
  const update = (i, obj) => I(items.map((w) => (w.i === i ? { ...w, ...obj } : w)))
  const save = async () => {
    if (
      await configure(
        {
          layout: 'grid',
          bannerPositions: positions,
          boardName: name,
          boards: { ...prefs.boards, [name]: items },
        },
        '首页布局已保存',
      )
    )
      E(false)
  }
  useEffect(() => {
    if (!layoutEdit) {
      N(mode)
      I(prefs.boards?.[mode] || defaultsFor(mode))
    }
  }, [layoutEdit, mode])
  return (
    <>
      <div className="between wrap boardControls">
        <div className="row">
          {['综合', '工作', '生活', '娱乐'].map((k) => (
            <Button
              key={k}
              kind={k === name ? 'primary' : ''}
              onClick={() => {
                N(k)
                const a = prefs.boards?.[k] || defaultsFor(k)
                I(a)
                if (!layoutEdit) configure({ boardName: k, boards: { ...prefs.boards, [k]: a } }, null)
              }}
            >
              {k}
            </Button>
          ))}
        </div>
        <div className="row">
          {layoutEdit && (
            <>
              <Button onClick={() => I(items.map((x) => ({ ...x, width: 4 })))}>三栏等宽</Button>
              <Button
                onClick={async () => {
                  if (await configure({ layout: 'default' })) E(false)
                }}
              >
                恢复双栏
              </Button>
              <Button kind="primary" onClick={save}>
                保存布局
              </Button>
            </>
          )}
          {setup}
        </div>
      </div>
      <div className="widgetGrid">
        {items.map(({ i, width, hidden, locked }) =>
          !grid[i] || (hidden && !layoutEdit) ? null : (
            <div
              className="widget"
              style={{ gridColumn: 'span ' + width }}
              key={i}
              onDragOver={(e) => {
                if (layoutEdit && !locked) e.preventDefault()
              }}
              onDrop={(e) => {
                if (!layoutEdit || locked) return
                e.preventDefault()
                const from = e.dataTransfer.getData('application/widget')
                if (!from) return
                const a = items.filter((x) => !x.locked),
                  index = a.findIndex((x) => x.i === i)
                a.splice(
                  index,
                  0,
                  ...a.splice(
                    a.findIndex((x) => x.i === +from),
                    1,
                  ),
                )
                I(items.map((x) => (x.locked ? x : a.shift())))
              }}
            >
              {layoutEdit && (
                <div
                  className="between wrap controls"
                  draggable={!locked}
                  onDragStart={(e) => e.dataTransfer.setData('application/widget', String(i))}
                >
                  <b>⠿ {labels[i]}</b>
                  <select
                    aria-label="占用列数"
                    disabled={locked}
                    value={width}
                    onChange={(e) => update(i, { width: +e.target.value })}
                  >
                    {[3, 4, 5, 6, 7, 8, 9, 12].map((n) => (
                      <option key={n} value={n}>
                        {n} 列
                      </option>
                    ))}
                  </select>
                  <button onClick={() => update(i, { hidden: !hidden })}>
                    {hidden ? '显示' : '隐藏'}
                  </button>
                  <button onClick={() => update(i, { locked: !locked })}>
                    {locked ? '解锁' : '固定'}
                  </button>
                </div>
              )}
              {!hidden && grid[i]}
            </div>
          ),
        )}
      </div>
    </>
  )
}
