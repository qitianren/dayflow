import React, { useState } from 'react'
import {
  useApp,
  id,
  Button,
  Field,
  Page,
  Title,
  Select,
  Modal,
  Tabs,
  useEdit,
  titleField,
  dayField,
  descField,
  Form,
  Gallery,
  weekDays,
  Step,
  Chart,
  Bar,
  mins,
} from './ui.jsx'
import { Trophy, Clock3, CalendarDays, Wallet, NotebookPen, Users, CircleCheck } from 'lucide-react'
import { at, day, clock, timerSegments, durationOn, pity, shift, sum } from './shared.mjs'
import { download } from './client/download.mjs'
import { Markdown } from './client/Markdown.jsx'
const opts = (a) => Object.fromEntries(a.map((x) => [x.id, x.title]))
const num = (k, label, min = 0) => [k, label, 'number', { min, step: 1 }, true]
export function ManualTime({ game, pr }) {
  const { open, close, save, today, toast } = useApp()
  return (
    <Button
      onClick={() =>
        open(
          <Form
            name="补录时段"
            initial={{ day: today, title: game?.title || pr?.title || '开发工作' }}
            close={close}
            inputs={[
              titleField,
              dayField,
              ['start', '开始', 'time', {}, true],
              ['end', '结束（较早表示次日）', 'time', {}, true],
            ]}
            onSave={(v) => {
              const a = at(v.day, v.start),
                b = at(v.start > v.end ? shift(v.day, 1) : v.day, v.end)
              return save({
                id: id(),
                title: v.title,
                type: 'timer',
                kind: game ? 'play' : 'work',
                projectId: pr?.id,
                gameId: game?.id,
                manual: true,
                started: null,
                periods: [[a, b]],
                finished: b,
                elapsed: b - a,
              })
            }}
          />,
        )
      }
    >
      补录时段
    </Button>
  )
}
export function Projects({ pr, list, pick, view }) {
  const { of, task, save, change, today } = useApp(),
    edit = useEdit()
  const [v, V] = useState(''),
    [q, Q] = useState(''),
    [priority, P] = useState('')
  const rows = list.filter(
    (t) =>
      (!v || t.version === v) &&
      (!priority || +t.priority === +priority) &&
      [t.kind, t.title, t.tag].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  const pending = rows.filter((t) => t.state !== 'done')
  const release = (r = {}) =>
    edit(
      'milestone',
      '版本与里程碑',
      [
        titleField,
        dayField,
        ['body', '更新清单', 'textarea'],
        ['status', '状态', 'select', { 计划中: '计划中', 已发布: '已发布' }],
      ],
      {
        title: v || pr?.version || '',
        day: today,
        status: '计划中',
        projectId: pr?.id,
        body: rows
          .filter((t) => t.state === 'done')
          .map((t) => '- ' + t.title)
          .join('\n'),
        ...r,
      },
      (x) =>
        x.status === '已发布' &&
        pending.length &&
        !window.confirm(
          '仍有以下工作项未完成，确认本地记录发布？\n' + pending.map((t) => t.title).join('\n'),
        )
          ? false
          : x,
    )
  if (view === '项目库')
    return (
      <section className="card fields">
        <h3>所有项目</h3>
        {of('project').map((p) => {
          const work = of('task').filter((t) => t.projectId === p.id),
            left = work.filter((t) => t.state !== 'done')
          return (
            <div key={p.id} className="record">
              <div className="between">
                <button className="link" onClick={() => pick(p.id)}>
                  {p.title}
                </button>
                <span>
                  {p.status === 'archived' ? '已归档' : p.milestone} ·{' '}
                  {work.length ? work.length - left.length + ' / ' + work.length : '尚未安排'}
                </span>
                <Button
                  onClick={() => {
                    if (
                      p.status === 'archived' ||
                      !left.length ||
                      window.confirm(
                        '仍有 ' +
                          left.length +
                          ' 项未完成：\n' +
                          left.map((x) => x.title).join('\n') +
                          '\n保留这些任务并归档项目？',
                      )
                    )
                      change(
                        p,
                        { status: p.status === 'archived' ? 'active' : 'archived' },
                        '项目状态已更新',
                      )
                  }}
                >
                  {p.status === 'archived' ? '重新启用' : '归档项目'}
                </Button>
              </div>
              <p>{p.desc}</p>
            </div>
          )
        })}
      </section>
    )
  return (
    <section className="card fields">
      <div className="row">
        <input placeholder="标题 / 标签 / bug" value={q} onChange={(e) => Q(e.target.value)} />
        <input placeholder="版本筛选" value={v} onChange={(e) => V(e.target.value)} />
        <Select
          value={priority}
          options={{ '': '所有优先级', 1: '低', 2: '中', 3: '高' }}
          onChange={(e) => P(e.target.value)}
        />
        <Button onClick={() => release()}>生成更新清单</Button>
      </div>
      {of('milestone')
        .filter((x) => x.projectId === pr?.id)
        .map((x) => (
          <button className="result" key={x.id} onClick={() => release(x)}>
            {x.day} · {x.title} · {x.status}
          </button>
        ))}
      <h4>工作项 · {rows.length}</h4>
      {rows.map((t) => (
        <button key={t.id} className="result" onClick={() => task(t)}>
          {t.title}{' '}
          <small>
            {t.version || '未分配版本'} · {t.unscheduled ? '待排期' : t.day} ·{' '}
            {t.state === 'done' ? '已完成' : '未完成'}
          </small>
        </button>
      ))}
    </section>
  )
}
export function Entertainment({ view }) {
  const { of, task, today, timers, now, prefs } = useApp(),
    edit = useEdit()
  const games = of('game'),
    [g, G] = useState(''),
    game = games.find((x) => x.id === g) || games[0]
  const ofGame = (k) => of(k).filter((x) => x.gameId === game?.id)
  const avatars = ofGame('avatar'),
    [a, A] = useState(''),
    account = avatars.find((x) => x.id === a) || avatars[0]
  const [poolId, B] = useState(''),
    pools = ofGame('pool'),
    pool = pools.find((p) => p.id === poolId) || pools[0]
  const form = (type, name, fields, extra = {}, x = {}) =>
    edit(type, name, [titleField, ...fields], { gameId: game.id, day: today, ...extra, ...x })
  const role = (x = {}) =>
    form(
      'avatar',
      '本地账号与角色',
      [
        dayField,
        ['alias', '账号别名（请勿填写密码）'],
        num('level', '等级'),
        ['gear', '装备'],
        ['assets', '资源与数量', 'textarea'],
      ],
      {},
      x,
    )
  const drawPool = (x = {}) =>
    form(
      'pool',
      '卡池设置',
      [
        ['threshold', '保底次数（空白表示未配置）', 'number', { min: 1, step: 1 }],
        ['shared', '共享组名（相同名称共享进度）'],
        ['rule', '重置条件说明'],
      ],
      {},
      x,
    )
  const draw = (x = {}) =>
    form(
      'pull',
      '抽卡记录',
      [
        dayField,
        num('number', '本次抽数', 1),
        ['resetAt', '本次最后一次触发重置的抽序（从 1 开始）', 'number', { step: 1, min: 1 }],
        descField,
      ],
      { title: '抽取结果', poolId: pool.id, avatarId: account.id, number: 10 },
      x,
    )
  const event = (x = {}) =>
    form(
      'event',
      '限时活动',
      [
        dayField,
        ['ends', '截止日期', 'date', { min: x.day || '2000-01-01' }, true],
        ['finishTime', '结束时间', 'time'],
        descField,
      ],
      { finishTime: '23:59' },
      x,
    )
  const achieve = (x = {}) => form('achievement', '记录成就', [dayField, descField], {}, x)
  const stat = pool && account && pity(pool, [...pools, ...ofGame('pull')], account.id)
  const dates = Array.from({ length: 7 }, (_, i) => shift(today, i - 6))
  const time = (id, d) => timers.filter((x) => x.gameId === id).reduce((n, t) => n + durationOn(t, d), 0)
  const cost = (d) =>
    sum(
      of('expense').filter((x) => x.day === d),
      'amount',
    )
  if (!game) return <section className="card">请先添加一款游戏。</section>
  return (
    <section className="card fields">
      <div className="row wrap">
        <Select
          aria-label="当前游戏"
          value={game.id}
          options={opts(games)}
          onChange={(e) => G(e.target.value)}
        />
        {view === '账号与抽卡' && (
          <>
            <Button onClick={() => role()}>添加角色</Button>
            <Button onClick={() => drawPool()}>新建卡池</Button>
          </>
        )}
        {view === '活动与成就' && (
          <>
            <Button onClick={() => event()}>添加活动</Button>
            <Button onClick={() => achieve()}>解锁成就</Button>
          </>
        )}
        {view === '娱乐统计' && <ManualTime game={game} />}
      </div>
      {view === '账号与抽卡' ? (
        <>
          <small>仅使用本机别名。每条记录按所选游戏、角色、卡池归档。</small>
          {account && (
            <div className="row">
              <Select
                aria-label="当前角色"
                options={opts(avatars)}
                value={account.id}
                onChange={(e) => A(e.target.value)}
              />
              <Button onClick={() => role(account)}>编辑角色 · Lv.{account.level}</Button>
            </div>
          )}
          {pool && (
            <div className="row">
              <Select
                aria-label="当前卡池"
                options={opts(pools)}
                value={pool.id}
                onChange={(e) => B(e.target.value)}
              />
              <Button onClick={() => drawPool(pool)}>编辑卡池</Button>
            </div>
          )}
          {stat && (
            <>
              <div className="between">
                <h3>
                  累计 {stat.total} 抽{' '}
                  {stat.remaining != null ? ' · 距保底 ' + stat.remaining + ' 抽' : ''}
                </h3>
                <Button kind="primary" onClick={() => draw()}>
                  记录抽卡
                </Button>
              </div>
              <small>
                {pool.rule}　{pool.shared && '共享组 · ' + pool.shared}
              </small>
              {ofGame('pull')
                .filter((x) => x.avatarId === account.id && x.poolId === pool.id)
                .map((x) => (
                  <button className="result" key={x.id} onClick={() => draw(x)}>
                    {x.day} · {x.title}　{x.number} 抽　{x.desc}
                  </button>
                ))}
            </>
          )}
        </>
      ) : view === '活动与成就' ? (
        <>
          <Title icon={CalendarDays}>活动日历</Title>
          {ofGame('event')
            .sort((a, b) => a.ends.localeCompare(b.ends))
            .map((x) => {
              const end = at(x.ends, x.finishTime),
                expired = now > end
              return (
                <div className="between" key={x.id}>
                  <button onClick={() => event(x)}>
                    {x.title}　{x.day} — {x.ends}
                  </button>
                  <small>
                    {expired ? '已结束' : '剩余 ' + Math.ceil((end - now) / 3600000) + ' 小时'}
                  </small>
                  {!expired && (
                    <Button
                      onClick={() =>
                        task({
                          source: 'play',
                          title: x.title,
                          gameId: game.id,
                          day: x.day > today ? x.day : today,
                          ends: x.ends,
                          eventId: x.id,
                        })
                      }
                    >
                      安排活动
                    </Button>
                  )}
                </div>
              )
            })}
          <Title icon={Trophy}>成就墙</Title>
          <div className="games">
            {ofGame('achievement')
              .sort((a, b) => b.day.localeCompare(a.day))
              .map((x) => (
                <Button key={x.id} icon={Trophy} onClick={() => achieve(x)}>
                  {x.day} · {x.title}
                </Button>
              ))}
          </div>
        </>
      ) : (
        <>
          <Title icon={Clock3}>近七天 · 分钟</Title>
          <Chart
            labels={dates.map((d) => d.slice(5))}
            values={dates.map((d) => Math.round(time(game.id, d) / 60))}
          />
          <h3>时长排行</h3>
          {games
            .map((x) => [x.title, dates.reduce((n, d) => n + time(x.id, d), 0)])
            .sort((a, b) => b[1] - a[1])
            .map(([s, t], i) => (
              <div key={i}>
                {i + 1}. {s}　{mins(t)}
              </div>
            ))}
          <Title icon={Wallet}>每周消费 · 元</Title>
          <Chart labels={dates.map((d) => d.slice(5))} values={dates.map(cost)} />
        </>
      )}
    </section>
  )
}
export function ReviewPlus({ date, from, to, report, articles }) {
  const { timers, open, close, save, of, task, review, go } = useApp(),
    edit = useEdit()
  const inside = (d) => d >= from && d <= to
  const spans = timers
    .flatMap((t) =>
      timerSegments(t).map(([a, b]) => [Math.max(a, at(from)), Math.min(b, at(shift(to, 1))), t]),
    )
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0])
  const mood = articles.map((x) => x.mood).filter(Boolean)
  const notes = of('milestoneLife').filter((x) => inside(x.day))
  const [manual, M] = useState(false)
  const content =
    report +
    (manual
      ? '\n\n' +
        articles
          .map((x) => [x.day, x.body, x.gain, x.improve, x.tomorrow].filter(Boolean).join('\n'))
          .join('\n\n')
      : '')
  const prev = of('review').find((r) => r.day === date)
  return (
    <section className="card fields">
      <div className="between">
        <h3>时间分配与核对</h3>
        <Button
          onClick={() => task({ day: shift(date, 1), title: prev?.tomorrow || prev?.improve || '' })}
        >
          安排明天
        </Button>
      </div>
      <div className="row wrap">
        {Object.entries({ work: '开发', focus: '专注', play: '游戏', break: '休息' }).map(([k, s]) => (
          <span className="pill" key={k}>
            {s}　{mins(spans.filter((x) => x[2].kind === k).reduce((n, [a, b]) => n + b - a, 0) / 1000)}
          </span>
        ))}
      </div>
      {spans.map(([a, b, t], i) => (
        <div key={i} className="between">
          <small>
            {day(a)} {clock(new Date(a))} — {clock(new Date(b))}
          </small>
          {t.title} {spans.slice(0, i).some((x) => x[1] > a) ? '· 与前段重叠' : ''}
        </div>
      ))}
      <details>
        <summary>活动明细与心情分布</summary>
        {[...new Set(mood)].map((s) => (
          <span key={s} className="pill">
            {s} · {mood.filter((m) => s === m).length} 天
          </span>
        ))}
        {['workout', 'meal', 'log', 'expense', 'water']
          .flatMap((k) => of(k))
          .filter((x) => inside(x.day))
          .map((r) => (
            <button
              className="result"
              key={r.id}
              onClick={() => go({ workout: 4, meal: 5, water: 5, expense: 6, log: 3 }[r.type], r.day)}
            >
              {r.day} · {r.title} {r.kcal && r.kcal + ' 千卡'} {r.ml && r.ml + ' ml'}
            </button>
          ))}
      </details>
      <details>
        <summary>个人里程碑 · {notes.length} 条</summary>
        <Button
          onClick={() =>
            edit('milestoneLife', '新里程碑', [titleField, dayField, descField], { day: date })
          }
        >
          新增里程碑
        </Button>
        {notes.map((x) => (
          <p key={x.id}>
            {x.day} · {x.title}　{x.desc}
          </p>
        ))}
      </details>
      <details className="reportPrint">
        <summary>
          预览与导出 · {from} 至 {to}
        </summary>
        <label>
          <input type="checkbox" checked={manual} onChange={() => M(!manual)} /> 包含个人日记
        </label>
        <pre>{content}</pre>
        <div className="row wrap">
          <Button onClick={() => download(date + '.txt', content)}>保存 TXT</Button>
          <Button onClick={() => download(date + '.md', '# ' + date + '\n' + content)}>
            保存 Markdown
          </Button>
          <Button
            onClick={() => save({ type: 'note', title: date + ' 复盘副本', id: id(), body: content })}
          >
            存为便签
          </Button>
          <Button
            onClick={() => {
              document.body.classList.add('reportOnly')
              window.print()
              document.body.classList.remove('reportOnly')
            }}
          >
            打印所选内容
          </Button>
        </div>
      </details>
    </section>
  )
}
