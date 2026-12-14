import { Insights } from './insights.jsx'
import { Security, Transfer, Preferences, Maintenance } from './manage.jsx'
import { ReviewPlus } from './records.jsx'
import React, { useState, useEffect } from 'react'
import {
  FileText,
  Trash2,
  Download,
  RotateCcw,
  Plus,
  X,
  Clock3,
  CalendarCheck,
  CalendarDays,
  HardDrive,
  Save,
  Palette,
  ShieldCheck,
  Power,
  Check,
  Timer,
  Utensils,
  Dumbbell,
  Gamepad2,
  Smile,
  NotebookPen,
  Settings2,
  Database,
  Activity,
  ChevronRight,
} from 'lucide-react'
import {
  useApp,
  id,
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
  weekDays,
} from './ui.jsx'
import {
  day,
  clock,
  shift,
  at,
  timerSegments,
  durationOn,
  defaults,
  modules,
  appVersion,
} from './shared.mjs'
import { useDraft } from './client/useDraft.js'
import { download } from './client/download.mjs'
import { Markdown } from './client/Markdown.jsx'
import { Tasks, done } from './plans.jsx'
export function Review() {
  const { today, of, review, timers, on, destination, tasks, go, change, save, prefs } = useApp()
  const [date, set] = useState(/^\d{4}-/.test(destination) ? destination : today)
  const [period, V] = useState('每日复盘')
  const list = on(date)
  const next = shift(date, 1)
  const moves = tasks.filter(
    (t) => !list.includes(t) && t.moves?.some((m) => m.date === date && !m.removed),
  )
  const count = list.filter(done).length
  const [from, to] =
    period === '周报'
      ? [weekDays(date)[0], weekDays(date)[6]]
      : period === '月报'
        ? [date.slice(0, 8) + '01', shift(shift(date.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)]
        : period === '年度总结'
          ? [date.slice(0, 4) + '-01-01', date.slice(0, 4) + '-12-31']
          : [date, date]
  const inside = (d) => d >= from && d <= to
  const range = tasks.filter(
    (t) => inside(t.day) && !t.unscheduled && !['skipped', 'cancelled'].includes(t.state),
  )
  const records = timers.filter((t) => t.kind !== 'break')
  function time(k) {
    return records
      .filter((t) => k.includes(t.kind))
      .reduce(
        (n, t) =>
          n +
          timerSegments(t).reduce(
            (s, [a, b]) => s + Math.max(0, Math.min(b, at(shift(to, 1))) - Math.max(a, at(from))),
            0,
          ) /
            1000,
        0,
      )
  }
  const stats = [
    [
      '任务完成',
      range.filter(done).length +
        ' / ' +
        (range.length +
          tasks.filter((t) => !inside(t.day) && t.moves?.some((m) => inside(m.date) && !m.removed))
            .length),
      CalendarCheck,
      'blue',
    ],
    ['专注与工作', mins(time(['focus', 'work'])), Clock3, 'purple'],
    [
      '训练时长',
      of('workout')
        .filter((w) => inside(w.day))
        .reduce((a, w) => a + Number(w.minutes), 0) + ' 分钟',
      Dumbbell,
      'green',
    ],
    [
      '热量摄入',
      Math.round(
        of('meal')
          .filter((m) => inside(m.day))
          .reduce((s, m) => s + m.kcal, 0),
      ) + ' 千卡',
      Utensils,
      'orange',
    ],
    ['游戏时长', mins(time(['play'])), Gamepad2, 'purple'],
  ]
  const report =
    stats.map(([k, v]) => k + '　' + v).join('\n') +
    '\n\n已完成事项\n' +
    range
      .filter(done)
      .map((t) => '- ' + t.title)
      .join('\n')
  const articles = of('review').filter((r) => inside(r.day))
  function exportReview() {
    const body = articles
      .map((r) => [r.day, r.mood, r.body, r.gain, r.improve, r.tomorrow].filter(Boolean).join('\n\n'))
      .join('\n\n')
    download(date + period + '.md', '# ' + date + ' ' + period + '\n\n' + report + '\n\n' + body)
  }
  return (
    <Page
      name="今日总结"
      sub={dateText(date) + ' · 根据本地记录自动汇总'}
      actions={
        <>
          <DateNav {...{ date, set }} />
          <Button icon={Download} onClick={exportReview}>
            导出 Markdown
          </Button>
          <Button onClick={() => window.print()}>打印 / PDF</Button>
        </>
      }
    >
      <Tabs items={['每日复盘', '周报', '月报', '年度总结']} value={period} set={V} />
      <div className="stats">
        {stats.map(([name, value, icon, color]) => (
          <Step key={name} {...{ name, value, icon, color }} />
        ))}
      </div>
      {period === '每日复盘' ? (
        <div className="split">
          <Journal key={date} date={date} />
          <div className="stack">
            <section className="card">
              <Title icon={CalendarDays}>每日收尾</Title>
              <p className="soft">
                剩余 {list.length - count} 项 · 已延期 {moves.length} 项
              </p>
              {list
                .filter((t) => !done(t))
                .map((t) => (
                  <div className="record" key={t.id}>
                    <Tasks list={[t]} compact />
                    <div className="row wrap">
                      <Button onClick={() => change(t, { state: 'skipped' }, '已跳过')}>跳过</Button>
                      <Button onClick={() => change(t, { state: 'cancelled' }, '已取消')}>
                        取消任务
                      </Button>
                      <button
                        className="link"
                        onClick={() => change(t, { day: next, core: false }, '已延期')}
                      >
                        移至 {dateText(next)} →
                      </button>
                    </div>
                  </div>
                ))}
              {moves.map((t) => (
                <div key={t.id} className="result">
                  {t.title}
                  <small>已移至 {t.day}</small>
                </div>
              ))}
              {!list.length && !moves.length && <Button onClick={() => go(1, date)}>查看当天计划</Button>}
            </section>
            <section className="card">
              <Title icon={FileText}>自动总结</Title>
              <p className="summaryText">{report}</p>
            </section>
          </div>
        </div>
      ) : (
        <section className="card">
          <Title icon={Activity}>
            {period} · {from} 至 {to}
          </Title>
          <p className="summaryText">{report}</p>
          <Insights
            {...{ from, to, period }}
            jump={(d) => {
              set(d)
              V('每日复盘')
            }}
          />
          {articles.map((r) => (
            <div key={r.id} className="record">
              <b>
                {r.day}　{r.mood}
              </b>
              <Markdown text={[r.body, r.gain, r.improve].filter(Boolean).join('\n')} />
            </div>
          ))}
        </section>
      )}
      <ReviewPlus {...{ date, from, to, report, articles }} />
    </Page>
  )
}
function Journal({ date }) {
  const { review, toast } = useApp()
  const {
    value: r,
    patch,
    status,
    flush,
  } = useDraft(review(date) || { id: 'review-' + date, type: 'review', title: date + ' 复盘', day: date })
  const props = (k) => ({
    value: r[k] ?? '',
    onChange: (e) => patch({ [k]: e.target.value }),
    onBlur: flush,
  })
  const sleep = r.bed && r.wake ? ((at(date, r.wake) - at(date, r.bed)) / 3600000 + 24) % 24 : 0
  return (
    <section className="card journal">
      <Title icon={NotebookPen} right={<small>{status}</small>}>
        我的复盘
      </Title>
      <div className="fields">
        <div className="row wrap">
          {['愉快', '平静', '期待', '疲惫', '低落'].map((m) => (
            <Button key={m} kind={m === r.mood ? 'primary' : ''} onClick={() => patch({ mood: m })}>
              {m}
            </Button>
          ))}
        </div>
        <div className="cols three">
          {[
            ['energy', '精力'],
            ['stress', '压力'],
            ['score', '自评'],
          ].map(([k, s]) => (
            <Field key={k} label={s}>
              <Select
                options={{ '': '未记录', 1: '1 / 5', 2: '2 / 5', 3: '3 / 5', 4: '4 / 5', 5: '5 / 5' }}
                {...props(k)}
              />
            </Field>
          ))}
        </div>
        <div className="cols">
          <Field label="入睡" type="time" {...props('bed')} />
          <Field label="起床" type="time" {...props('wake')} />
        </div>
        <Field label="睡眠质量">
          <Select options={{ '': '未记录', 好: '好', 一般: '一般', 差: '差' }} {...props('quality')} />
        </Field>
        {sleep > 0 && <small>睡眠时长 {sleep.toFixed(1)} 小时</small>}
        {[
          ['body', '今天的日记'],
          ['gain', '今天的收获'],
          ['improve', '遇到的问题与改进'],
          ['tomorrow', '明天的想法'],
        ].map(([k, name], i) => (
          <Field key={k} label={name}>
            <textarea placeholder={i ? '写一点…' : '今天过得怎么样？'} rows={i ? 2 : 5} {...props(k)} />
          </Field>
        ))}
        <Gallery images={r.images} set={(images) => patch({ images }, true)} />
        <Button
          kind={r.finished ? 'light' : 'primary'}
          icon={Check}
          onClick={async () => {
            if (await patch({ finished: !r.finished }, true))
              toast(r.finished ? '已重新打开' : '今日复盘已完成')
          }}
        >
          {r.finished ? '已完成复盘 · 重新打开' : '完成复盘'}
        </Button>
      </div>
    </section>
  )
}
function Restore({ b }) {
  const { post, close, api, snap } = useApp(),
    [text, set] = useState(''),
    [busy, lock] = useState(false)
  return (
    <Modal name="恢复完整备份" close={close}>
      <p className="explain">
        已校验 {new Date(b.at).toLocaleString()} 的数据库和 {b.count}{' '}
        个附件。恢复会替换当前的记录、图片和个人偏好。系统会先完整备份现有数据，失败则停止恢复。
      </p>
      <Field label="输入“恢复”继续" value={text} onChange={(e) => set(e.target.value)} />
      <div className="actions">
        <Button onClick={close}>取消</Button>
        <Button
          kind="danger"
          disabled={busy || text !== '恢复'}
          onClick={async () => {
            lock(true)
            await post('restore', { id: b.id, seq: snap.seq, confirm: text })
            lock(false)
          }}
        >
          确认恢复
        </Button>
      </div>
    </Modal>
  )
}
function Mirror() {
  const { snap, post, toast } = useApp()
  const [folder, F] = useState(snap.mirror.folder || ''),
    [busy, B] = useState(false)
  async function set(path) {
    B(true)
    const r = await post('backup-location', { folder: path })
    if (r) {
      F(r.mirror.folder || '')
      toast(path ? '第二份整包已保存并校验' : '已停用第二目录，原文件保留')
    }
    B(false)
  }
  return (
    <details>
      <summary>第二备份目录 · {snap.mirror.folder ? '已启用' : '未启用'}</summary>
      <div className="fields">
        <small>
          选择可信的本地文件夹。启用时立即写入一份完整包，此后自动备份时同步写入。副本按相同份数保留，换目录会保留旧文件。普通记录未加密。
        </small>
        {snap.mirror.folder && (
          <small style={{ overflowWrap: 'anywhere' }}>
            {snap.mirror.folder} · 最近校验 {new Date(snap.mirror.at).toLocaleString()}
          </small>
        )}
        <Field
          label="已有文件夹的完整路径"
          placeholder="D:\个人备份"
          value={folder}
          onChange={(e) => F(e.target.value)}
        />
        <div className="row">
          <Button disabled={busy || !folder.trim()} onClick={() => set(folder.trim())}>
            {busy ? '正在校验…' : '保存目录并验证'}
          </Button>
          {snap.mirror.folder && (
            <Button disabled={busy} onClick={() => set('')}>
              停用第二目录
            </Button>
          )}
        </div>
      </div>
    </details>
  )
}
export function Settings() {
  const { prefs, configure, all, post, api, open, close, toast, snap, save, exit, upload } = useApp()
  const [tab, T] = useState('外观与个人'),
    [o, patch] = useState(prefs),
    [busy, set] = useState(false)
  const field = (k, type = 'text') => ({
    type,
    value: o[k] ?? '',
    onChange: (e) => patch({ ...o, [k]: type === 'number' ? Number(e.target.value) : e.target.value }),
  })
  const backup = async () => {
    set(true)
    if (await post('backup', {})) toast('完整备份已创建并校验')
    set(false)
  }
  return (
    <Page
      name="数据与设置"
      sub="仅保存在这台电脑，无需登录"
      actions={
        <Button icon={HardDrive} kind="primary" disabled={busy} onClick={backup}>
          {busy ? '正在备份…' : '立即完整备份'}
        </Button>
      }
    >
      <Tabs
        items={[
          '外观与个人',
          '专注与提醒',
          '导航与规则',
          '隐私保护',
          '备份与恢复',
          '导入导出',
          '回收站',
          '本地运行',
        ]}
        value={tab}
        set={T}
      />
      {['外观与个人', '专注与提醒'].includes(tab) ? (
        <section className="card settings">
          <Title icon={Palette}>{tab}</Title>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const result = await configure(o, '设置已保存')
              if (result) patch(result)
            }}
          >
            <div className="fields">
              {tab === '外观与个人' ? (
                <>
                  <Field label="昵称" placeholder="首页问候语使用的名字" {...field('name')} />
                  <Field label="首页语录" placeholder="保持热爱，奔赴山海。" {...field('quote')} />
                  <Field label="首页布局">
                    <Select
                      options={{
                        default: '综合双栏',
                        reverse: '备忘在左',
                        single: '单栏阅读',
                        grid: '自由网格',
                      }}
                      {...field('layout')}
                    />
                  </Field>
                  <Field label="横幅背景">
                    <div className="row wrap">
                      {o.wallpaper && (
                        <img
                          alt="横幅"
                          style={{ width: 125, height: 54, objectFit: 'cover', borderRadius: 8 }}
                          src={'/files/' + o.wallpaper}
                        />
                      )}
                      <label className="btn">
                        选择本机图片
                        <input
                          type="file"
                          hidden
                          accept="image/gif,image/jpeg,image/png,image/webp"
                          onChange={async (e) => {
                            const img = await upload(e.target.files[0])
                            if (img) patch((p) => ({ ...p, wallpaper: img, images: [img] }))
                          }}
                        />
                      </label>
                      <Button onClick={() => patch({ ...o, wallpaper: null, images: [] })}>
                        恢复山湖插画
                      </Button>
                    </div>
                  </Field>
                  <Field label="重要摘要 · 勾选显示，拖动排序">
                    <div className="summarySort">
                      {(o.summaryOrder || [0, 1, 2, 3]).map((j) => (
                        <div
                          key={j}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('application/dayflow', String(j))}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault()
                            const from = e.dataTransfer.getData('application/dayflow')
                            if (!from) return
                            const order = (o.summaryOrder || [0, 1, 2, 3]).slice(),
                              at = order.indexOf(j)
                            order.splice(order.indexOf(+from), 1)
                            order.splice(at, 0, +from)
                            patch({ ...o, summaryOrder: order })
                          }}
                        >
                          <input
                            aria-label={['开发', '健身', '饮食', '游戏'][j]}
                            type="checkbox"
                            checked={!o.hidden?.includes(j)}
                            onChange={(e) =>
                              patch({
                                ...o,
                                hidden: e.target.checked
                                  ? o.hidden.filter((v) => v !== j)
                                  : [...(o.hidden || []), j],
                              })
                            }
                          />
                          {['开发', '健身', '饮食', '游戏'][j]} ⠿
                        </div>
                      ))}
                    </div>
                  </Field>
                  <label>
                    <input
                      type="checkbox"
                      checked={!o.hideFocus}
                      onChange={() => patch({ ...o, hideFocus: !o.hideFocus })}
                    />{' '}
                    显示首页专注计时
                  </label>
                  <Field label="外观">
                    <Select
                      options={{ light: '浅色', dark: '深色', system: '跟随系统' }}
                      {...field('theme')}
                    />
                  </Field>
                  <Field label="强调色">
                    <div className="row">
                      {['#356CF6', '#7d54db', '#0a927c', '#dd624b', '#db5796'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={'colorBtn ' + (o.color === c ? 'on' : '')}
                          style={{ background: c }}
                          onClick={() => patch({ ...o, color: c })}
                        />
                      ))}
                      <input type="color" {...field('color')} />
                    </div>
                  </Field>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!o.still}
                      onChange={() => patch({ ...o, still: !o.still })}
                    />{' '}
                    关闭过渡动画
                  </label>
                </>
              ) : (
                <>
                  <div className="cols">
                    <Field label="复盘提醒" required {...field('reviewAt', 'time')} />
                    <Field label="次日自动结算" required {...field('settleAt', 'time')} />
                  </div>
                  <small>
                    每日结算仅顺延未完成的普通及开发任务。训练和餐食保留在原日，游戏周期独立。
                  </small>
                  <div className="cols three">
                    {[
                      ['focus', '专注分钟'],
                      ['rest', '短休息'],
                      ['longRest', '长休息'],
                    ].map(([k, s]) => (
                      <Field key={k} label={s} min="1" max="240" required {...field(k, 'number')} />
                    ))}
                  </div>
                  <Field label="每月娱乐预算（元）" min="1" required {...field('budget', 'number')} />
                </>
              )}
            </div>
            <div className="actions">
              <Button
                onClick={() =>
                  patch({
                    ...o,
                    ...(tab === '外观与个人'
                      ? {
                          name: '',
                          quote: '',
                          theme: defaults.theme,
                          color: defaults.color,
                          still: false,
                          wallpaper: null,
                          images: [],
                          layout: 'default',
                          hideFocus: false,
                          hidden: [],
                          summaryOrder: [0, 1, 2, 3],
                        }
                      : {
                          focus: 25,
                          rest: 5,
                          longRest: 15,
                          reviewAt: '22:00',
                          settleAt: '04:00',
                          budget: 500,
                        }),
                  })
                }
              >
                恢复此页默认值
              </Button>
              <button className="btn primary">保存设置</button>
            </div>
          </form>
        </section>
      ) : tab === '隐私保护' ? (
        <Security />
      ) : tab === '导航与规则' ? (
        <Preferences />
      ) : tab === '导入导出' ? (
        <Transfer />
      ) : tab === '备份与恢复' ? (
        <section className="card">
          <Title icon={Database}>完整备份</Title>
          <Mirror />
          <p className="explain">
            {prefs.backupEvery === 'manual'
              ? '仅手动备份'
              : prefs.backupEvery === 'week'
                ? '每七天备份'
                : '每日备份'}
            ，保留最近 {prefs.backupCount} 份自动备份。手动和恢复前备份单独保留。
            <br />
            {snap.directory}\\Backups
          </p>
          <label className="btn">
            导入本机完整备份包
            <input
              hidden
              type="file"
              accept=".dayflow"
              onChange={async (e) => {
                const f = e.target.files[0]
                if (!f) return
                try {
                  await api('import-package', f, true)
                  toast('校验通过，选择导入的备份进行恢复')
                } catch (e) {
                  toast(e.message)
                }
              }}
            />
          </label>{' '}
          <small>最多 512 MB，仅选择自己制作的备份。普通记录未加密。</small>
          {snap.backups.map((b) => (
            <div className="result" key={b.id}>
              <b>
                {
                  {
                    'before-clean': '附件清理前',
                    'before-reset': '重置前',
                    import: '导入',
                    auto: '自动',
                    manual: '手动',
                    'before-restore': '恢复前',
                  }[b.kind]
                }
                备份
              </b>
              <span>{new Date(b.at).toLocaleString()}</span>
              <small>
                {b.count} 个附件 · {(b.size / 1048576).toFixed(2)} MB
              </small>
              <a
                className="link"
                href={'/api/package?id=' + b.id}
                download={'Dayflow-' + b.id + '.dayflow'}
              >
                导出整包
              </a>
              <Button
                onClick={async () => {
                  if (await post('check', { id: b.id })) open(<Restore b={b} />)
                }}
              >
                校验与恢复
              </Button>
            </div>
          ))}
          {!snap.backups.length && <Empty title="暂无备份" desc="可以立即创建首份完整备份。" />}
        </section>
      ) : tab === '回收站' ? (
        <section className="card">
          <Title icon={Trash2}>回收站</Title>
          {all
            .filter((x) => x.deleted && !['draft', 'training'].includes(x.type))
            .map((x) => (
              <div className="result" key={x.id}>
                {x.title}
                <small>{day(x.deleted)}</small>
                <Button icon={RotateCcw} onClick={() => save({ ...x, deleted: null }, '已恢复')}>
                  恢复
                </Button>
              </div>
            ))}
          {!all.some((x) => x.deleted && !['draft', 'training'].includes(x.type)) && (
            <Empty title="回收站为空" />
          )}
        </section>
      ) : (
        <section className="card settings">
          <Title icon={HardDrive}>本地运行状态</Title>
          <p className="explain">
            Dayflow · {appVersion}
            <br />
            SQLite 数据库已连接 · 数据修订号 {snap.seq}
            <br />
            数据位置　{snap.directory}
            <br />
            服务地址　{location.origin}
          </p>
          <Maintenance />
          <div className="row wrap">
            <Button
              icon={Download}
              onClick={() =>
                download('Dayflow-' + day() + '.json', JSON.stringify(all, null, 2), 'application/json')
              }
            >
              导出记录 JSON（不含图片）
            </Button>
            <Button
              kind="danger"
              icon={Power}
              onClick={() =>
                open(
                  <Confirm
                    name="退出本地程序"
                    message="将停止这台电脑的 Dayflow 服务。下次双击启动图标即可继续使用。"
                    ok="退出程序"
                    action={async () => {
                      if (await post('exit', {})) exit()
                    }}
                  />,
                )
              }
            >
              退出程序
            </Button>
          </div>
        </section>
      )}
    </Page>
  )
}
