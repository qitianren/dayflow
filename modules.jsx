import { session, Training, Kitchen, RecipeMeal } from './health.jsx'
import { useDraft } from './client/useDraft.js'
import { goalFor } from './shared.mjs'
import { Projects, ManualTime, Entertainment } from './records.jsx'
import React, { useState, useEffect } from 'react'
import {
  Plus,
  FolderKanban,
  FileText,
  CalendarDays,
  Bug,
  CodeXml,
  Timer,
  Trash2,
  Check,
  Copy,
  Star,
  Play,
  MoreHorizontal,
  Dumbbell,
  ClipboardList,
  Scale,
  Activity,
  Flame,
  X,
  Clock3,
  Utensils,
  Target,
  Droplets,
  Gamepad2,
  Film,
  Wallet,
  Gamepad,
  BookOpen,
  ChevronRight,
  Link2,
  Pause,
} from 'lucide-react'
import {
  useApp,
  id,
  short,
  Button,
  Small,
  Page,
  Title,
  Modal,
  Field,
  Tabs,
  Gallery,
  Empty,
  Confirm,
  dateText,
  DateNav,
  useEdit,
  titleField,
  descField,
  dayField,
  Form,
  Step,
  Bar,
  pct,
  mins,
  Chart,
  Select,
} from './ui.jsx'
import { day, clock, shift, at, durationOn } from './shared.mjs'
import { Tasks, done, useTimer } from './plans.jsx'
import { Markdown } from './client/Markdown.jsx'
export function Work() {
  const { of, destination, task, save, go, tasks, today, change, timer, timers, open, close, toast } =
      useApp(),
    edit = useEdit(),
    { start, control } = useTimer()
  const projects = of('project'),
    [current, pick] = useState(destination),
    pr = current === 'unassigned' ? null : projects.find((p) => p.id === current) || projects[0]
  const [view, V] = useState('看板'),
    list = tasks.filter((t) => t.source === 'dev' && (pr ? t.projectId === pr.id : !t.projectId))
  const project = (p = {}) =>
    edit(
      'project',
      p.id ? '编辑项目' : '新建项目',
      [
        titleField,
        descField,
        ['due', '目标日期', 'date'],
        ['version', '版本号'],
        ['milestone', '下一里程碑'],
      ],
      p,
    )
  const add = (state = 'todo') => task({ source: 'dev', projectId: pr?.id, kind: 'task', state })
  const log = (kind, x = {}) =>
    edit(
      kind,
      kind === 'log' ? '开发日志' : '项目资料',
      [
        titleField,
        kind === 'log'
          ? dayField
          : [
              'kind',
              '类型',
              'select',
              { snippet: '代码片段', note: '技术笔记', link: '常用链接', release: '版本记录' },
            ],
        ['body', '内容', 'textarea', {}, true],
        kind === 'log' ? ['problem', '问题与解决', 'textarea'] : ['language', '语言'],
        kind === 'log' ? ['next', '下一步'] : ['tag', '分类与标签'],
      ],
      { day: today, projectId: pr?.id, kind: 'snippet', ...x },
    )
  const stages = { todo: '待处理', doing: '进行中', verify: '待验证', done: '已完成' }
  const kind = { task: '任务', requirement: '需求', bug: 'Bug' }
  return (
    <Page
      name={pr?.title || '开发工作'}
      sub={
        pr
          ? [pr.version || '未设置版本', pr.milestone, pr.due && '目标 ' + pr.due]
              .filter(Boolean)
              .join(' · ')
          : '管理项目、开发任务与技术资料'
      }
      actions={
        <>
          <Select
            aria-label="切换项目"
            options={{
              ...Object.fromEntries(projects.map((p) => [p.id, p.title])),
              unassigned: '未指定项目',
            }}
            value={pr?.id || 'unassigned'}
            onChange={(e) => pick(e.target.value)}
          />
          {pr && <Small title="编辑项目" icon={MoreHorizontal} onClick={() => project(pr)} />}
          <Button onClick={() => project()}>新建项目</Button>
          <Button kind="primary" icon={Plus} onClick={() => add()}>
            新增工作项
          </Button>
        </>
      }
    >
      <Tabs
        items={['看板', '项目库', '列表与版本', '需求', 'Bug', '开发日志', '项目资料', '工时统计']}
        value={view}
        set={V}
      />
      {['列表与版本', '项目库'].includes(view) ? (
        <Projects
          {...{ pr, list, view }}
          pick={(v) => {
            pick(v)
            V('看板')
          }}
        />
      ) : !pr && !list.length && view === '看板' ? (
        <div className="card">
          <Empty
            icon={FolderKanban}
            title="从你的第一个项目开始"
            desc="把需求、任务和 Bug 放进同一块开发看板。"
            action={
              <Button kind="primary" icon={Plus} onClick={() => project()}>
                创建项目
              </Button>
            }
          />
        </div>
      ) : view === '看板' ? (
        <div className="board">
          {Object.entries(stages).map(([k, v], i) => (
            <div
              className="lane"
              key={k}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const t = list.find((t) => t.id === e.dataTransfer.getData('text/plain'))
                if (t && t.state !== k) change(t, { state: k, previous: t.state }, '状态已同步')
              }}
            >
              <div className="row">
                <i
                  className="dot"
                  style={{ background: ['#97a6bc', '#3879ff', '#ee9b4e', '#23b58c'][i] }}
                />
                <b>{v}</b>
                <small>{list.filter((t) => t.state === k).length}</small>
                <div className="spacer" />
                <Small icon={Plus} title={'添加' + v} onClick={() => add(k)} />
              </div>
              {list
                .filter((t) => t.state === k)
                .map((t) => (
                  <div
                    key={t.id}
                    className="ticket"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                  >
                    <div className="between">
                      <span className={'pill ' + (t.kind === 'bug' ? 'food' : 'dev')}>
                        {kind[t.kind] || '任务'}
                      </span>
                      <Small title="详情" icon={MoreHorizontal} onClick={() => task(t)} />
                    </div>
                    <button className="ticketName" onClick={() => task(t)}>
                      {t.title}
                    </button>
                    <div className="between">
                      <small>{dateText(t.day)}</small>
                      <Small title="开始计时" icon={Play} onClick={() => start(t, 'work')} />
                    </div>
                    <Select
                      aria-label="变更状态"
                      value={k}
                      options={stages}
                      onChange={(e) => change(t, { state: e.target.value, previous: k }, '已同步计划')}
                    />
                  </div>
                ))}
            </div>
          ))}
        </div>
      ) : ['需求', 'Bug'].includes(view) ? (
        <section className="card">
          <Button
            icon={Plus}
            onClick={() =>
              task({ source: 'dev', projectId: pr?.id, kind: view === 'Bug' ? 'bug' : 'requirement' })
            }
          >
            新增{view}
          </Button>
          <Tasks list={list.filter((t) => t.kind === (view === 'Bug' ? 'bug' : 'requirement'))} />
        </section>
      ) : view === '工时统计' ? (
        <section className="card">
          <Title icon={Clock3} right={<ManualTime pr={pr} />}>
            项目工时
          </Title>
          {timers
            .filter((t) => t.projectId === pr?.id && t.kind !== 'break')
            .map((t) => (
              <div className="result" key={t.id}>
                <span>
                  {day(t.created)}　{t.title}
                </span>
                <b>{mins(((t.elapsed || 0) + (t.started ? Date.now() - t.started : 0)) / 1000)}</b>
              </div>
            ))}
          <small>专注与开发共用计时记录，休息时间单列。</small>
        </section>
      ) : (
        <section className="card">
          <Button icon={Plus} onClick={() => log(view === '开发日志' ? 'log' : 'material')}>
            新增{view}
          </Button>
          {of(view === '开发日志' ? 'log' : 'material')
            .filter((x) => x.projectId === pr?.id)
            .map((x) => (
              <div key={x.id} className="record">
                <div className="between">
                  <button onClick={() => log(x.type, x)}>
                    <b>{x.title}</b>　{x.day}
                  </button>
                  <Small
                    icon={Copy}
                    title="复制"
                    onClick={() => navigator.clipboard.writeText(x.body).then(() => toast('已复制'))}
                  />
                </div>
                {x.kind === 'snippet' ? <pre>{x.body}</pre> : <Markdown text={x.body} />}
              </div>
            ))}
        </section>
      )}
      <section className="card between wrap">
        <span>
          项目进度　{list.filter(done).length} / {list.length}
        </span>
        <span>
          今日工时　
          {mins(
            timers
              .filter((t) => t.projectId === pr?.id && ['work', 'focus'].includes(t.kind))
              .reduce((a, t) => a + durationOn(t, today), 0),
          )}
        </span>
        {timer ? (
          <Button onClick={() => control('finish')}>结束当前计时</Button>
        ) : (
          <Button
            icon={Timer}
            onClick={() => start({ title: pr?.title || '开发工作', projectId: pr?.id }, 'work')}
          >
            项目计时
          </Button>
        )}
      </section>
    </Page>
  )
}
function useDay() {
  const { destination, today } = useApp()
  return useState(/^\d{4}-/.test(destination) ? destination : today)
}
function LinkedTasks({ source, date, action }) {
  const { on, task, of } = useApp()
  const list = on(date).filter((t) => t.source === source)
  return (
    <section className="card">
      <Title
        icon={CalendarDays}
        right={
          <Button kind="light" icon={Plus} onClick={() => task({ source, day: date })}>
            添加安排
          </Button>
        }
      >
        当日安排
      </Title>
      {list.length ? (
        list.map((x) => (
          <div className="row" key={x.id}>
            <div className="flex1">
              <Tasks list={[x]} compact />
            </div>
            {action && !x.rest && (
              <Button onClick={() => action(x)}>
                {done(x) && source === 'food' && !of('meal').some((m) => m.taskId === x.id)
                  ? '待补分量'
                  : '录入'}
              </Button>
            )}
          </div>
        ))
      ) : (
        <p className="soft">当天没有安排</p>
      )}
    </section>
  )
}
function Workout({ date, initial, task }) {
  const { save, trash, close, of } = useApp()
  const [first] = useState(() => ({
    title: task?.title || '',
    id: id(),
    day: date,
    type: 'workout',
    taskId: task?.id,
    minutes: '',
    sets: [{ name: '', weight: '', reps: '' }],
    ...(task?.routine ? { ...session(task.routine), title: task.title } : {}),
    ...initial,
  }))
  const {
    value,
    patch: write,
    flush,
    status,
  } = useDraft(
    of('training').find((x) => x.id === 'draft-' + first.id) || {
      id: 'draft-' + first.id,
      type: 'training',
      title: '训练草稿',
      value: first,
    },
  )
  const w = value.value
  const patch = (p, instant = false) => write({ value: { ...w, ...p } }, instant)
  const [rest, R] = useState(0)
  const work = async (e) => {
    e.preventDefault()
    const draft = await flush()
    if (!draft) return
    const x = { ...w, sets: w.sets.filter((s) => s.name.trim() && s.confirmed !== false) }
    if (
      w.sets.some((s) => s.confirmed === false) &&
      !window.confirm('将保存 ' + x.sets.length + ' 个已确认组，忽略未勾选组。继续吗？')
    )
      return
    const items = [x]
    if (task && !done(task)) items.push({ ...task, state: 'done' })
    if (draft.rev) items.push({ ...draft, deleted: Date.now() })
    if (await save(items, '训练已保存')) close()
  }
  return (
    <Modal name="记录训练" close={close} side>
      <form onSubmit={work}>
        <div className="fields">
          <Field
            label="训练名称"
            required
            value={w.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
          <div className="cols">
            <Field
              label="训练时间（分钟）"
              type="number"
              min="1"
              value={w.minutes}
              required
              onChange={(e) => patch({ minutes: +e.target.value })}
            />
            <Field
              label="训练日期"
              type="date"
              value={w.day}
              onChange={(e) => patch({ day: e.target.value })}
            />
          </div>
          <div className="between">
            <h3>逐组记录</h3>
            <Button onClick={() => R(Date.now() + 60000)} icon={Timer}>
              {rest > Date.now() ? Math.ceil((rest - Date.now()) / 1000) + ' 秒' : '休息 60 秒'}
            </Button>
          </div>
          {w.sets.map((s, i) => (
            <div key={i}>
              {s.goal && (
                <small>
                  目标 {s.goal.weight} kg × {s.goal.reps} · 组间 {s.goal.rest} 秒{' '}
                </small>
              )}
              <div className="row setRow">
                {['name', 'weight', 'reps'].map((k, j) => (
                  <input
                    key={k}
                    type={j ? 'number' : 'text'}
                    min={0}
                    step="any"
                    value={s[k]}
                    placeholder={['动作名称', 'kg', '次数'][j]}
                    onChange={(e) =>
                      patch({ sets: w.sets.map((z, a) => (a === i ? { ...z, [k]: e.target.value } : z)) })
                    }
                  />
                ))}
                <button
                  type="button"
                  aria-label={'确认第' + (i + 1) + '组'}
                  className={'check ' + (s.confirmed !== false && s.name ? 'on' : '')}
                  onClick={() => {
                    const ok = s.confirmed === false
                    patch({ sets: w.sets.map((z, j) => (j === i ? { ...z, confirmed: ok } : z)) }, true)
                    if (ok) R(Date.now() + (s.goal?.rest ?? 60) * 1000)
                  }}
                >
                  {s.confirmed !== false && s.name ? '✓' : ''}
                </button>
                <Small
                  title="移除"
                  icon={X}
                  onClick={() => patch({ sets: w.sets.filter((_, j) => j !== i) })}
                />
              </div>
            </div>
          ))}
          <Button
            icon={Plus}
            onClick={() =>
              patch({ sets: [...w.sets, { name: w.sets.at(-1)?.name || '', weight: '', reps: '' }] })
            }
          >
            增加一组
          </Button>
          {rest > Date.now() && (
            <div className="row">
              <Button onClick={() => R(rest + 30000)}>延长 30 秒</Button>
              <Button onClick={() => R(0)}>跳过休息</Button>
            </div>
          )}
          <div className="cols">
            <Field
              label="有氧活动"
              value={w.cardio || ''}
              onChange={(e) => patch({ cardio: e.target.value })}
            />
            <Field
              label="距离 (km)"
              type="number"
              min={0}
              step="any"
              value={w.distance || ''}
              onChange={(e) => patch({ distance: e.target.value })}
            />
          </div>
          {w.distance > 0 && w.minutes > 0 && (
            <small>全程平均配速 {(w.minutes / w.distance).toFixed(2)} 分钟/km</small>
          )}
          <small>{status} · 自由记录按已填动作保存，模板仅统计勾选组。</small>
          <Field label="训练感受">
            <textarea value={w.desc || ''} onChange={(e) => patch({ desc: e.target.value })} />
          </Field>
          <Gallery images={w.images} set={(images) => patch({ images })} />
        </div>
        <div className="actions">
          {w.rev && (
            <Button
              kind="danger"
              onClick={async () => {
                if (await trash(w)) close()
              }}
            >
              删除记录
            </Button>
          )}
          <Button onClick={close}>取消</Button>
          <button className="btn primary">保存训练</button>
        </div>
      </form>
    </Modal>
  )
}
export function Fitness() {
  const { of, open, destination, go } = useApp(),
    [date, set] = useDay(),
    edit = useEdit(),
    [view, V] = useState('训练记录')
  const list = of('workout'),
    ws = list.filter((w) => w.day === date),
    measures = of('measurement').sort((a, b) => b.day.localeCompare(a.day))
  const add = (initial, task) => open(<Workout {...{ date, initial, task }} />)
  const weigh = (x = {}) =>
    edit(
      'measurement',
      '记录身体数据',
      [
        dayField,
        ['weight', '体重 (kg)', 'number', { min: 1 }, true],
        ['fat', '体脂率 (%)', 'number', { max: 100 }],
        ['height', '身高 (cm)', 'number'],
        ['waist', '腰围 (cm)', 'number'],
        ['goal', '目标体重 (kg)', 'number'],
        ['angle', '照片角度', 'select', { 正面: '正面', 侧面: '侧面', 背面: '背面' }],
        ['strategy', '阶段', 'select', { 维持: '维持', 增肌: '增肌', 减脂: '减脂' }],
        ['targetDay', '目标日期', 'date'],
        ['girths', '其他围度 (cm)'],
      ],
      { day: date, title: '身体数据', ...x },
      (x) => x,
      { children: (o, set) => <Gallery images={o.images} set={(images) => set({ ...o, images })} /> },
    )
  useEffect(() => {
    if (destination === 'new') add()
  }, [])
  const volume = (w) => w.sets.reduce((n, s) => n + Number(s.weight) * Number(s.reps), 0)
  return (
    <Page
      name="健身计划"
      actions={
        <>
          <DateNav {...{ date, set }} />
          <Button icon={Scale} onClick={() => weigh()}>
            记录体重
          </Button>
          <Button kind="primary" icon={Plus} onClick={() => add()}>
            记录训练
          </Button>
        </>
      }
    >
      <div className="stats">
        <Step
          icon={Timer}
          color="green"
          name="当日时长"
          value={ws.reduce((a, w) => a + w.minutes, 0) + ' 分钟'}
        />
        <Step icon={Dumbbell} name="训练容量" value={ws.reduce((a, w) => a + volume(w), 0) + ' kg'} />
        <Step
          icon={Scale}
          color="purple"
          name="最近体重"
          value={measures[0]?.weight ? measures[0].weight + ' kg' : '—'}
        />
      </div>
      <Tabs value={view} set={V} items={['训练记录', '训练历史', '身体数据', '训练模板', '成效与对比']} />
      {of('training').map((d) => (
        <div key={d.id} className="card between">
          <b>
            {d.value.day}　{d.value.title || '未完成训练'}
          </b>
          <Button
            onClick={() =>
              add(
                d.value,
                of('task').find((t) => t.id === d.value.taskId),
              )
            }
          >
            继续记录
          </Button>
        </div>
      ))}
      {['训练模板', '成效与对比'].includes(view) ? (
        <Training {...{ view, date, add }} />
      ) : view === '身体数据' ? (
        <section className="card">
          <Title icon={Activity}>体重趋势</Title>
          <Chart
            labels={measures
              .slice(0, 10)
              .reverse()
              .map((x) => x.day.slice(5))}
            values={measures
              .slice(0, 10)
              .reverse()
              .map((x) => x.weight)}
          />
          {measures.map((x) => (
            <div className="record" key={x.id}>
              <button className="result" onClick={() => weigh(x)}>
                {x.day}　{x.weight} kg　{x.fat ? '体脂 ' + x.fat + '%' : ''}　
                {x.goal ? '目标 ' + x.goal + ' kg' : ''}
                <ChevronRight size={17} />
              </button>
              <Gallery images={x.images} />
            </div>
          ))}
        </section>
      ) : (
        <>
          {view === '训练记录' && (
            <LinkedTasks
              source="fitness"
              date={date}
              action={(t) =>
                add(
                  list.find((w) => w.taskId === t.id),
                  t,
                )
              }
            />
          )}
          <section className="card">
            <Title
              icon={Dumbbell}
              color="green"
              right={<MoreLink onClick={() => go(5, date)}>查看饮食</MoreLink>}
            >
              {view}
            </Title>
            {!(view === '训练历史' ? list : ws).length && (
              <Empty
                icon={Dumbbell}
                title="还没有训练记录"
                desc="记录实际重量、次数和用时，追踪每一次进步。"
              />
            )}
            {(view === '训练历史' ? list : ws).map((w) => (
              <div key={w.id} className="record">
                <button className="result" onClick={() => add(w)}>
                  <b>{w.title}</b>
                  {w.day} · {w.minutes} 分钟 · {volume(w)} kg
                  <ChevronRight size={16} />
                </button>
                {w.sets.map((s, i) => (
                  <p key={i}>
                    第 {i + 1} 组　{s.name}　{s.weight && s.weight + ' kg'}　{s.reps && s.reps + ' 次'}
                  </p>
                ))}
                <Gallery images={w.images} />
              </div>
            ))}
          </section>
        </>
      )}
    </Page>
  )
}
function MoreLink({ children, ...rest }) {
  return (
    <button className="link" {...rest}>
      {children}
      <ChevronRight size={15} />
    </button>
  )
}
const foods = [
  ['鸡蛋', 144, 13.3, 2.8, 8.8],
  ['熟米饭', 116, 2.6, 25.9, 0.3],
  ['全脂牛奶', 61, 3.2, 4.8, 3.3],
  ['燕麦片', 379, 13.2, 67.7, 6.5],
  ['香蕉', 89, 1.1, 22.8, 0.3],
  ['苹果', 52, 0.3, 13.8, 0.2],
  ['熟鸡胸肉', 165, 31, 0, 3.6],
]
const nutrients = ['kcal', 'protein', 'carb', 'fat'],
  labels = ['热量 (千卡)', '蛋白质 (g)', '碳水 (g)', '脂肪 (g)']
function Meal({ date, kind, initial, task }) {
  const { save, trash, close, of } = useApp()
  const [search, Q] = useState('')
  const [o, set] = useState({
    type: 'meal',
    id: id(),
    day: date,
    title: task?.title || '',
    kind,
    taskId: task?.id,
    grams: 100,
    ...initial,
  })
  const options = [
    ...foods,
    ...of('food').map((f) => [f.title, ...nutrients.map((k) => f[k]), f.per]),
  ].filter((v) => v[0].includes(search))
  function calc(food, grams) {
    set({
      ...o,
      grams,
      base: food,
      title: food[0],
      ...Object.fromEntries(nutrients.map((k, j) => [k, Math.round((grams * food[j + 1]) / 10) / 10])),
    })
  }
  async function submit(e) {
    e.preventDefault()
    if (await save(task && !done(task) ? [o, { ...task, state: 'done' }] : o, '已更新实际摄入')) close()
  }
  return (
    <Modal name="记录餐食" close={close} side>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="餐次">
            <Select
              value={o.kind}
              options={{ 早餐: '早餐', 午餐: '午餐', 晚餐: '晚餐', 加餐: '加餐' }}
              onChange={(e) => set({ ...o, kind: e.target.value })}
            />
          </Field>
          <input
            type="search"
            placeholder="查找本机食物"
            value={search}
            onChange={(e) => Q(e.target.value)}
          />
          <Field label="从本地食物库选择（每 100g 参考值）">
            <select value="" onChange={(e) => calc(options[e.target.value], o.grams)}>
              <option disabled value="">
                选择食物或在下方手动填写
              </option>
              {options.map((f, i) => (
                <option key={i} value={i}>
                  {f[0]} · {f[1]} 千卡
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="食物名称"
            required
            value={o.title}
            onChange={(e) => set({ ...o, title: e.target.value })}
          />
          {o.base?.[5] && (
            <Field
              label={'份数 · 每份 ' + o.base[5] + ' 克'}
              type="number"
              min={0}
              step="any"
              value={o.grams / o.base[5]}
              onChange={(e) => calc(o.base, e.target.value * o.base[5])}
            />
          )}
          <Field
            label="实际食用量 (g)"
            type="number"
            min="0.1"
            step="any"
            required
            value={o.grams}
            onChange={(e) =>
              o.base ? calc(o.base, e.target.value) : set({ ...o, grams: e.target.value })
            }
          />
          <div className="cols">
            {nutrients.map((k, i) => (
              <Field
                key={k}
                label={labels[i]}
                type="number"
                min="0"
                step="any"
                required={i === 0}
                value={o[k] ?? ''}
                onChange={(e) => set({ ...o, [k]: e.target.value === '' ? null : +e.target.value })}
              />
            ))}
          </div>
          <small>可按食品包装修正本次数据，未填写的营养素保留为空。</small>
          <Gallery images={o.images} set={(images) => set({ ...o, images })} />
        </div>
        <div className="actions">
          {o.rev && (
            <Button
              kind="danger"
              onClick={async () => {
                if (await trash(o)) close()
              }}
            >
              删除记录
            </Button>
          )}
          <Button onClick={close}>取消</Button>
          <button className="btn primary">确认食用</button>
        </div>
      </form>
    </Modal>
  )
}
export function Food() {
  const { of, prefs: settings, rows, configure, save, open, trash, destination } = useApp(),
    [date, set] = useDay(),
    edit = useEdit()
  const prefs = goalFor(date, settings, rows),
    [view, V] = useState('分餐记录')
  const meals = of('meal').filter((m) => m.day === date),
    water = of('water').filter((m) => m.day === date)
  const add = (kind = '早餐', initial, task) =>
    open(
      task?.recipe || initial?.lines ? (
        <RecipeMeal task={task || { day: date }} old={initial} />
      ) : (
        <Meal {...{ date, kind, initial, task }} />
      ),
    )
  const addFood = (x) =>
    edit(
      'food',
      '自定义食物',
      [
        titleField,
        ['per', '每份克数（可选）', 'number', { min: 0.1 }],
        ['mode', '生重或熟重', 'select', { 生重: '生重', 熟重: '熟重', 包装: '包装' }],
        ...nutrients.map((k, i) => [k, '每 100g ' + labels[i], 'number', {}, true]),
      ],
      x,
    )
  const targets = () =>
    edit(
      'target',
      '当天手动目标',
      [
        ...nutrients.map((k, i) => [k, labels[i], 'number', { min: 1 }, true]),
        ['water', '饮水 (ml)', 'number', { min: 1 }, true],
      ],
      {
        ...Object.fromEntries([...nutrients, 'water'].map((k) => [k, prefs[k]])),
        day: date,
        title: '当天手动目标',
        ...of('target').find((x) => x.day === date),
      },
    )
  const drink = async () =>
    save({ id: id(), type: 'water', title: '饮水', day: date, ml: 250 }, '已记录 250 ml')
  useEffect(() => {
    if (destination === 'new') add()
  }, [])
  return (
    <Page
      name="饮食计划"
      actions={
        <>
          <DateNav {...{ date, set }} />
          <Button onClick={() => addFood({})}>添加食物</Button>
          <Button kind="primary" icon={Plus} onClick={() => add()}>
            记录餐食
          </Button>
        </>
      }
    >
      <Tabs items={['分餐记录', '食谱与采购', '目标与趋势']} value={view} set={V} />
      {view !== '分餐记录' ? (
        <Kitchen
          {...{ date, view, add }}
          options={[...foods, ...of('food').map((f) => [f.title, ...nutrients.map((k) => f[k])])]}
        />
      ) : (
        <div className="split">
          <div className="stack">
            <LinkedTasks
              source="food"
              date={date}
              action={(t) =>
                add(
                  '午餐',
                  meals.find((m) => m.taskId === t.id),
                  t,
                )
              }
            />
            <section className="card">
              <Title icon={Utensils} color="orange">
                分餐记录
              </Title>
              {['早餐', '午餐', '晚餐', '加餐'].map((kind) => (
                <div className="record" key={kind}>
                  <div className="between">
                    <b>{kind}</b>
                    <Small title={'添加' + kind} icon={Plus} onClick={() => add(kind)} />
                  </div>
                  {meals
                    .filter((m) => m.kind === kind)
                    .map((m) => (
                      <button className="result" key={m.id} onClick={() => add(kind, m)}>
                        {m.title} · {m.grams} g <small>{m.kcal} 千卡</small>
                      </button>
                    ))}
                </div>
              ))}
            </section>
          </div>
          <div className="stack">
            <section className="card">
              <Title icon={Flame} color="orange" right={<MoreLink onClick={targets}>调整目标</MoreLink>}>
                当日摄入 · {prefs.mode}
              </Title>
              {nutrients.map((k, i) => {
                const v = meals.reduce((a, m) => a + (Number(m[k]) || 0), 0)
                return (
                  <div className="nutrition" key={k}>
                    <div className="between">
                      <span>{labels[i]}</span>
                      <b>
                        {Math.round(v * 10) / 10} / {prefs[k]}
                      </b>
                    </div>
                    <Bar
                      value={v}
                      total={prefs[k]}
                      color={['#ff9f53', '#22b999', '#5886ff', '#aa85ff'][i]}
                    />
                    {!i && (
                      <small>
                        {v > prefs.kcal ? '超出' : '剩余'} {Math.round(Math.abs(prefs.kcal - v))} 千卡
                      </small>
                    )}
                  </div>
                )
              })}
            </section>
            <details className="card">
              <summary>自定义食物库 · {of('food').length} 种</summary>
              {of('food').map((f) => (
                <button className="result" key={f.id} onClick={() => addFood(f)}>
                  {f.title} · {f.mode} · {f.kcal} 千卡 / 100 g
                </button>
              ))}
            </details>
            <section className="card">
              <Title
                icon={Droplets}
                right={
                  <Button kind="light" onClick={drink}>
                    ＋ 250 ml
                  </Button>
                }
              >
                饮水
              </Title>
              <h2>
                {water.reduce((a, w) => a + w.ml, 0)} / {prefs.water} ml
              </h2>
              <Button
                onClick={() =>
                  edit(
                    'water',
                    '饮水记录',
                    [['ml', '饮水量 (ml)', 'number', { min: 1, step: 1 }, true]],
                    { title: '饮水', day: date },
                  )
                }
              >
                自定义水量
              </Button>
              {!!water.length && (
                <button className="link" onClick={() => trash(water[0])}>
                  撤销最近一次
                </button>
              )}
            </section>
          </div>
        </div>
      )}
    </Page>
  )
}
export function Games() {
  const { of, open, task, today, prefs, timers, timer, destination, go } = useApp(),
    [view, V] = useState(
      destination === 'events' ? '活动与成就' : destination === 'tasks' ? '游戏任务' : '游戏库',
    ),
    edit = useEdit(),
    { start, control } = useTimer()
  const games = of('game'),
    media = of('media'),
    [filter, F] = useState('')
  const gameEdit = (x = {}, isMedia = false) =>
    edit(
      isMedia ? 'media' : 'game',
      x.id ? '编辑资料' : isMedia ? '添加影音或阅读' : '添加游戏',
      [
        titleField,
        isMedia
          ? ['kind', '作品类型', 'select', { 电影: '电影', 动漫: '动漫', 电视剧: '电视剧', 小说: '小说' }]
          : ['platform', '平台'],
        [
          'status',
          '状态',
          'select',
          isMedia
            ? { 想看: '想看', 进行中: '进行中', 已完成: '已完成' }
            : { 在玩: '在玩', 愿望单: '愿望单', 已通关: '已通关', 已搁置: '已搁置' },
        ],
        isMedia
          ? ['position', '当前集数、页码或章节']
          : ['progress', '主线进度 (%)', 'number', { max: 100 }],
        ['rating', '评分 (0–10)', 'number', { max: 10 }],
        ['tag', '类型与标签'],
        ['desc', '个人评价、攻略与心得', 'textarea'],
        !isMedia && ['side', '支线进度'],
      ],
      { status: isMedia ? '想看' : '在玩', kind: '电影', ...x },
      (x) => x,
      {
        side: true,
        children: (o, set) => <Gallery images={o.images} set={(images) => set({ ...o, images })} />,
      },
    )
  const expense = (x = {}) =>
    edit(
      'expense',
      '娱乐消费',
      [
        titleField,
        dayField,
        [
          'gameId',
          '游戏',
          'select',
          { '': '不关联', ...Object.fromEntries(games.map((g) => [g.id, g.title])) },
        ],
        ['amount', '金额 (元)', 'number', { min: 0.01, step: 0.01 }, true],
      ],
      { day: today, ...x },
    )
  const expenses = of('expense').filter((x) => x.day.slice(0, 7) === today.slice(0, 7)),
    spent = expenses.reduce((s, x) => s + Math.round(x.amount * 100), 0) / 100
  useEffect(() => {
    if (destination === 'new') gameEdit()
  }, [])
  const isMedia = view === '影音与阅读'
  return (
    <Page
      name="游戏娱乐"
      actions={
        <>
          <Button icon={Wallet} onClick={() => expense()}>
            记录消费
          </Button>
          <Button kind="primary" icon={Plus} onClick={() => gameEdit({}, isMedia)}>
            {isMedia ? '添加作品' : '添加游戏'}
          </Button>
        </>
      }
    >
      <div className="stats">
        <Step
          name="在玩游戏"
          icon={Gamepad2}
          color="purple"
          value={games.filter((g) => g.status === '在玩').length + ' 款'}
        />
        <Step
          name="今日娱乐"
          icon={Clock3}
          value={mins(
            timers.filter((t) => t.kind === 'play').reduce((s, t) => s + durationOn(t, today), 0),
          )}
        />
        <Step
          icon={Wallet}
          color="orange"
          name="本月消费 / 预算"
          value={'¥ ' + spent + ' / ' + prefs.budget}
        />
      </div>
      <Tabs
        items={['游戏库', '游戏任务', '活动与成就', '账号与抽卡', '消费明细', '娱乐统计', '影音与阅读']}
        value={view}
        set={V}
      />
      {['活动与成就', '账号与抽卡', '娱乐统计'].includes(view) ? (
        <Entertainment view={view} />
      ) : view === '游戏任务' ? (
        <LinkedTasks source="play" date={today} />
      ) : view === '消费明细' ? (
        <section className="card">
          <Title icon={Wallet}>本月支出</Title>
          {expenses.map((x) => (
            <button className="result" onClick={() => expense(x)} key={x.id}>
              {x.day}　{x.title}
              <b>¥ {x.amount}</b>
            </button>
          ))}
          <Bar value={spent} total={prefs.budget} />
          {spent > prefs.budget && <p>超出预算 ¥ {(spent - prefs.budget).toFixed(2)}</p>}
        </section>
      ) : (
        <>
          <input
            className="inlineInput"
            placeholder="搜索名称、平台、状态或标签"
            value={filter}
            onChange={(e) => F(e.target.value)}
          />
          <div className="games">
            {(isMedia ? media : games)
              .filter((g) =>
                [g.title, g.platform, g.tag, g.status, g.kind]
                  .join(' ')
                  .toLowerCase()
                  .includes(filter.toLowerCase()),
              )
              .map((g, i) => (
                <section className="card game" key={g.id}>
                  <button className={'cover c' + (i % 4)} onClick={() => gameEdit(g, isMedia)}>
                    {g.images?.length ? <img src={'/files/' + g.images[0]} /> : <span>{g.title}</span>}
                  </button>
                  <div className="between">
                    <b>{g.title}</b>
                    <Small title="编辑资料" icon={MoreHorizontal} onClick={() => gameEdit(g, isMedia)} />
                  </div>
                  <p>
                    {g.status} ·{' '}
                    {isMedia ? g.kind + ' ' + (g.position || '') : g.platform || '未设置平台'}
                  </p>
                  {isMedia && (
                    <Button
                      onClick={() =>
                        task({ source: 'play', title: g.title + ' · 继续 ' + (g.position || '') })
                      }
                    >
                      加入计划
                    </Button>
                  )}
                  {!isMedia && (
                    <>
                      <Bar value={g.progress} total={100} />
                      <div className="row wrap">
                        <Button
                          kind="light"
                          onClick={() =>
                            timer?.gameId === g.id ? control('finish') : start(null, 'play', g)
                          }
                        >
                          {timer?.gameId === g.id ? '停止计时' : '开始计时'}
                        </Button>
                        <Button
                          onClick={() => task({ source: 'play', title: g.title + ' · ', gameId: g.id })}
                        >
                          ＋ 任务
                        </Button>
                      </div>
                    </>
                  )}
                </section>
              ))}
          </div>
          {!(isMedia ? media : games).length && (
            <section className="card">
              <Empty
                icon={isMedia ? Film : Gamepad2}
                title={isMedia ? '记录你的观影与阅读进度' : '收藏喜欢的游戏'}
                desc="上传本地封面，记录进度和个人评价。"
                action={
                  <Button kind="light" onClick={() => gameEdit({}, isMedia)}>
                    开始添加
                  </Button>
                }
              />
            </section>
          )}
        </>
      )}
    </Page>
  )
}
