import React, { useState } from 'react'
import {
  useApp,
  id,
  Title,
  Button,
  Field,
  Small,
  Select,
  Modal,
  useEdit,
  titleField,
  dayField,
  weekDays,
  Gallery,
  Bar,
  Tabs,
} from './ui.jsx'
import { goalFor, sum, day, shift } from './shared.mjs'
import { Activity, Apple, ShoppingBag, Dumbbell, Plus, Trash2 } from 'lucide-react'
const nut = ['kcal', 'protein', 'carb', 'fat'],
  names = ['热量 (千卡)', '蛋白质 (g)', '碳水 (g)', '脂肪 (g)', '饮水 (ml)']
const opt = (a) => Object.fromEntries(a.map((x) => [x.id, x.title]))
export function Planner({ date, items, source, make }) {
  const { on, task, change, tasks, prefs, rows } = useApp()
  const [chosen, S] = useState('')
  return (
    <section className="card fields">
      <h3>本周安排</h3>
      <div className="row">
        <Select
          value={chosen}
          onChange={(e) => S(e.target.value)}
          options={{ '': '选择内容后点击日期安排', ...opt(items) }}
        />
        {source === 'fitness' && (
          <Button onClick={() => task({ source, day: date, title: '休息日', rest: true })}>
            安排休息日
          </Button>
        )}
      </div>
      <div className="weekSlots">
        {weekDays(date).map((d) => (
          <div
            key={d}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const val = e.dataTransfer.getData('text/plain')
              const t = tasks.find((t) => t.id === val && t.source === source),
                item = items.find((x) => x.id === val)
              if (item) return make(item, d)
              if (t && t.day !== d) {
                const other = on(d).filter((x) => x.source === source).length
                const future = goalFor(
                  d,
                  prefs,
                  rows.map((r) => (r.id === val ? { ...r, day: d } : r)),
                )
                if (
                  window.confirm(
                    '仅移动本次至 ' +
                      d +
                      '？当天已有 ' +
                      other +
                      ' 项同类安排，移动后为' +
                      future.mode +
                      '，目标 ' +
                      future.kcal +
                      ' 千卡。',
                  )
                )
                  change(t, { day: d }, '已更新本周安排')
              }
            }}
          >
            <Button
              onClick={() => {
                const item = items.find((x) => x.id === chosen)
                if (item) make(item, d)
                else task({ source, day: d })
              }}
            >
              {d.slice(5)} ＋
            </Button>
            {on(d)
              .filter((t) => t.source === source)
              .map((t) => (
                <button
                  className="slot"
                  key={t.id}
                  onClick={() => task(t)}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                >
                  {t.title}
                </button>
              ))}
          </div>
        ))}
      </div>
    </section>
  )
}
function Build({ source, initial = {}, options }) {
  const fitness = source === 'fitness'
  const { save, trash, close, of } = useApp(),
    [name, N] = useState(initial.title || ''),
    [lines, L] = useState(initial.lines || []),
    [which, W] = useState('')
  const fields = fitness ? ['groups', 'reps', 'weight', 'rest'] : ['grams'],
    names = fitness ? ['组数', '次数', '重量 kg', '休息秒数'] : ['每份克数']
  const list = fitness ? of('exercise').map((x) => [x.title, x.group]) : options
  const append = () => {
    if (which === '') return
    const f = list[Number(which)]
    L([
      ...lines,
      fitness
        ? { name: f[0], muscle: f[1], groups: 3, reps: 10, weight: 0, rest: 60 }
        : { name: f[0], base: f, grams: 100 },
    ])
  }
  return (
    <Modal name={fitness ? '训练模板' : '组合食谱'} close={close}>
      <form
        className="fields"
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            lines.length &&
            (await save({
              type: fitness ? 'routine' : 'recipe',
              id: id(),
              ...initial,
              title: name,
              lines,
            }))
          )
            close()
        }}
      >
        <Field label="名称" required value={name} onChange={(e) => N(e.target.value)} />
        <div className="row">
          <Select
            options={{
              '': fitness ? '选择动作' : '选择食材',
              ...Object.fromEntries(list.map((x, i) => [i, x[0]])),
            }}
            value={which}
            onChange={(e) => W(e.target.value)}
          />
          <Button disabled={which === ''} onClick={append}>
            添加一项
          </Button>
        </div>
        {!list.length && <small>请先在动作库添加动作。</small>}
        {lines.map((l, i) => (
          <div key={i} className="record">
            <b>{l.name}</b>
            <div className="row">
              {fields.map((f, j) => (
                <Field
                  key={f}
                  label={names[j]}
                  type="number"
                  min={f === 'weight' || f === 'rest' ? 0 : 1}
                  max={f === 'groups' ? 100 : 99999}
                  step={f === 'weight' || !fitness ? 'any' : 1}
                  required
                  value={l[f]}
                  onChange={(e) =>
                    L(lines.map((x, k) => (i === k ? { ...x, [f]: Number(e.target.value) } : x)))
                  }
                />
              ))}
              <Small title="移除" icon={Trash2} onClick={() => L(lines.filter((x) => x !== l))} />
            </div>
          </div>
        ))}
        <div className="actions">
          {initial.rev && (
            <Button
              onClick={async () => {
                if (await trash(initial)) close()
              }}
            >
              删除
            </Button>
          )}
          <button disabled={!lines.length} className="btn primary">
            保存组合
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function session(r) {
  return {
    title: r.title,
    sets: r.lines.flatMap((l) =>
      Array.from({ length: l.groups }, () => ({
        name: l.name,
        weight: '',
        reps: '',
        goal: l,
        confirmed: false,
      })),
    ),
  }
}
export function Training({ view, date, add }) {
  const { of, open, task, trash } = useApp(),
    edit = useEdit()
  const moves = of('exercise'),
    sets = of('workout').flatMap((x) => x.sets.map((s) => ({ ...s, day: x.day })))
  const exercises = (x = {}) =>
    edit(
      'exercise',
      '动作档案',
      [
        titleField,
        ['group', '肌群'],
        ['equipment', '器械'],
        ['unit', '重量口径', 'select', { 合计: '合计', 单只: '单只' }],
        ['style', '类型', 'select', { 力量: '力量', 有氧: '有氧' }],
      ],
      { style: '力量', unit: '合计', ...x },
    )
  const plans = of('routine'),
    make = (r, d) => task({ source: 'fitness', title: r.title, day: d, routine: r })
  const [angle, A] = useState('正面'),
    pics = of('measurement').filter((x) => x.images?.length && (x.angle || '正面') === angle)
  const [left, L] = useState(''),
    [right, R] = useState('')
  if (view === '训练模板')
    return (
      <div className="stack">
        <Planner items={plans} make={make} source="fitness" date={date} />
        <section className="card fields">
          <div className="between">
            <h3>训练模板</h3>
            <Button kind="primary" onClick={() => open(<Build source="fitness" />)}>
              新建模板
            </Button>
          </div>
          {plans.map((x) => (
            <div
              className="result"
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}
              key={x.id}
            >
              <b>{x.title}</b>
              <small>{x.lines.map((s) => s.name + ' × ' + s.groups).join('、')}</small>
              <Button onClick={() => open(<Build source="fitness" initial={x} />)}>编辑</Button>
              <Button onClick={() => make(x, date)}>安排训练</Button>
              <Button onClick={() => add(session(x))}>开始训练</Button>
            </div>
          ))}
        </section>
        <section className="card">
          <Title icon={Dumbbell} right={<Button onClick={() => exercises()}>添加动作</Button>}>
            动作库
          </Title>
          {moves.map((x) => (
            <button className="result" key={x.id} onClick={() => exercises(x)}>
              {x.title} · {x.group} · {x.equipment} · {x.style} · {x.unit}
            </button>
          ))}
        </section>
      </div>
    )
  return (
    <div className="stack">
      <section className="card">
        <Title icon={Activity}>个人最佳与训练频率</Title>
        {[...new Set(sets.map((x) => x.name))].map((k) => {
          const list = sets.filter((x) => x.name === k)
          return (
            <div key={k} className="result">
              {k}　{new Set(list.map((s) => s.day)).size} 天 · {list.length} 组
              <b>{Math.max(...list.map((x) => +x.weight || 0)) || '—'} kg</b>
            </div>
          )
        })}
      </section>
      <section className="card fields">
        <h3>身体照片对比</h3>
        <Select
          options={{ 正面: '正面', 侧面: '侧面', 背面: '背面' }}
          value={angle}
          onChange={(e) => A(e.target.value)}
        />
        <div className="cols">
          {[
            [left, L],
            [right, R],
          ].map(([v, set], i) => (
            <div key={i}>
              <Select
                options={{
                  '': '选择有照片的日期',
                  ...Object.fromEntries(pics.map((p) => [p.id, p.day])),
                }}
                value={v}
                onChange={(e) => set(e.target.value)}
              />
              {pics
                .find((x) => x.id === v)
                ?.images.map((hash) => (
                  <img key={hash} style={{ width: '100%' }} src={'/files/' + hash} />
                ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
export function RecipeMeal({ task, old, kind }) {
  const { save, close, trash } = useApp()
  const [lines, L] = useState(
    old?.lines || task.recipe.lines.map((x) => ({ ...x, grams: x.grams * (task.portions || 1) })),
  )
  const totals = Object.fromEntries(
    nut.map((key, j) => [
      key,
      Math.round(lines.reduce((a, l) => a + (l.grams * l.base[j + 1]) / 100, 0) * 10) / 10,
    ]),
  )
  return (
    <Modal name="核对实际分量" close={close}>
      <form
        className="fields"
        onSubmit={async (e) => {
          e.preventDefault()
          const value = {
            type: 'meal',
            title: task.title,
            id: id(),
            taskId: task.id,
            day: task.day,
            kind: task.mealKind || '午餐',
            ...old,
            lines,
            ...totals,
            grams: sum(lines, 'grams'),
          }
          if (
            await save(task.state && task.state !== 'done' ? [value, { ...task, state: 'done' }] : value)
          )
            close()
        }}
      >
        {lines.map((x, i) => (
          <Field
            key={i}
            label={x.name + ' (g)'}
            value={x.grams}
            type="number"
            step="any"
            required
            min="0"
            onChange={(e) => L(lines.map((v, k) => (i === k ? { ...v, grams: +e.target.value } : v)))}
          />
        ))}
        <p>
          {totals.kcal} 千卡 · 蛋白质 {totals.protein} g
        </p>
        <div className="actions">
          {old && (
            <Button
              onClick={async () => {
                if (await trash(old)) close()
              }}
            >
              删除记录
            </Button>
          )}
          <button className="btn primary" disabled={!sum(lines, 'grams')}>
            确认食用
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Kitchen({ date, view, options, add }) {
  const { of, on, save, task, open, prefs, rows, configure } = useApp(),
    edit = useEdit()
  const recipes = of('recipe'),
    make = (r, d) =>
      task({ day: d, title: r.title, recipe: r, source: 'food', portions: 1, mealKind: '午餐' })
  const [from, F] = useState(weekDays(date)[0]),
    [to, T] = useState(weekDays(date)[6])
  const [span, S] = useState(7)
  const supply = {}
  for (const t of of('task').filter(
    (t) => t.recipe && t.day >= from && t.day <= to && !['cancelled', 'skipped'].includes(t.state),
  ))
    for (const l of t.recipe.lines) supply[l.name] = (supply[l.name] || 0) + l.grams * (t.portions || 1)
  if (view === '食谱与采购')
    return (
      <div className="stack">
        <Planner source="food" date={date} items={recipes} make={make} />
        <div className="split">
          <section className="card fields">
            <Title
              icon={Apple}
              right={
                <Button kind="primary" onClick={() => open(<Build source="food" options={options} />)}>
                  新建食谱
                </Button>
              }
            >
              常用套餐
            </Title>
            {recipes.map((r) => (
              <div
                key={r.id}
                className="result"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
              >
                <b>{r.title}</b>
                <small>{r.lines.map((x) => x.name).join('、')}</small>
                <Button onClick={() => open(<Build source="food" options={options} initial={r} />)}>
                  编辑
                </Button>
                <Button onClick={() => make(r, date)}>安排用餐</Button>
              </div>
            ))}
            <h4>复用最近的食物</h4>
            {of('meal')
              .filter((x) => !x.lines)
              .slice(0, 10)
              .map((x) => (
                <Button
                  key={x.id}
                  onClick={() => add(x.kind, { ...x, day: date, rev: 0, id: id(), taskId: null })}
                >
                  {x.title}　{x.grams} g
                </Button>
              ))}
          </section>
          <section className="card fields">
            <Title icon={ShoppingBag}>采购清单</Title>
            <div className="cols">
              <Field label="开始" type="date" value={from} onChange={(e) => F(e.target.value)} />
              <Field label="结束" type="date" value={to} onChange={(e) => T(e.target.value)} />
            </div>
            <small>按计划克数合并食材，勾选只记录购买状态。</small>
            {Object.entries(supply).map(([name, g]) => {
              const item = of('shopping').find((r) => r.from === from && r.to === to && r.title === name)
              return (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={!!item?.bought && item.amount === g}
                    onChange={(e) =>
                      save({
                        type: 'shopping',
                        id: id(),
                        from,
                        to,
                        title: name,
                        ...item,
                        amount: g,
                        bought: e.target.checked,
                      })
                    }
                  />{' '}
                  {name}　{g} g
                </label>
              )
            })}
          </section>
        </div>
      </div>
    )
  const goal = goalFor(date, prefs, rows)
  const adjust = (key, estimate) => {
    const active = key === 'manual',
      existing = of('target').find((x) => x.day === date)
    const fields = [...nut, 'water'].map((k, i) => [k, names[i], 'number', { min: 1 }, true])
    const snapshot = (o) => Object.fromEntries([...nut, 'water'].map((k) => [k, o[k]]))
    const current = { ...snapshot(prefs), activeGoal: prefs.activeGoal, restGoal: prefs.restGoal }
    edit(
      'target',
      active ? '当天手动目标' : key === 'activeGoal' ? '训练日预设' : '休息日预设',
      fields,
      { ...snapshot(goal), ...(active ? existing : prefs[key]), ...(estimate ? { kcal: estimate } : {}) },
      (x) =>
        active
          ? { ...x, day: date }
          : {
              ...prefs,
              id: 'preferences',
              type: 'settings',
              title: '个人设置',
              [key]: x,
              goalHistory: [
                ...(prefs.goalHistory || [{ day: '0001-01-01', ...current }]).filter(
                  (y) => y.day !== date,
                ),
                { ...current, day: date, [key]: x },
              ],
            },
    )
  }
  return (
    <section className="card fields">
      <h3>
        {date} · {goal.mode}
      </h3>
      <Estimate date={date} use={(v) => adjust('manual', v)} />
      <div className="row wrap">
        <Button onClick={() => adjust('activeGoal')}>训练日预设</Button>
        <Button onClick={() => adjust('restGoal')}>休息日预设</Button>
        <Button onClick={() => adjust('manual')}>当天手动目标</Button>
      </div>
      <small>手动目标优先，其次按训练计划或已录训练选用预设。新的预设从选中日期生效。</small>
      <div className="between">
        <b>摄入与体重趋势</b>
        <Button onClick={() => S(span === 7 ? 30 : 7)}>最近 {span} 天 · 切换</Button>
      </div>
      {Array.from({ length: span }, (_, i) => shift(date, -i)).map((d) => {
        const meals = of('meal').filter((x) => x.day === d),
          g = goalFor(d, prefs, rows),
          cal = sum(meals, 'kcal')
        return (
          <div key={d} className="row">
            <span>{d}</span>
            <div className="flex1">
              <Bar value={cal} total={g.kcal} />
            </div>
            <small>
              {meals.length ? cal : '—'} / {g.kcal} 千卡 · {new Set(meals.map((x) => x.kind)).size} 餐 ·{' '}
              {of('measurement').find((m) => m.day === d)?.weight || '—'} kg
            </small>
          </div>
        )
      })}
    </section>
  )
}
function Estimate({ date, use }) {
  const { of } = useApp()
  const records = of('measurement')
    .filter((m) => m.day <= date)
    .sort((a, b) => b.day.localeCompare(a.day))
  const [p, P] = useState({
    height: records.find((x) => x.height)?.height || '',
    weight: records[0]?.weight || '',
    sex: '',
    age: '',
    factor: '',
  })
  const bind = (k) => ({ value: p[k], onChange: (e) => P({ ...p, [k]: e.target.value }) })
  const rest =
    p.height > 0 && p.weight > 0 && p.age >= 19 && p.age <= 78 && p.sex
      ? Math.round(p.weight * 10 + p.height * 6.25 - p.age * 5 + (p.sex === 'm' ? 5 : -161))
      : null
  const total = rest && p.factor > 0 ? Math.round(rest * p.factor) : null
  return (
    <details>
      <summary>静息与每日能量消耗估算</summary>
      <div className="fields">
        <small>
          使用 Mifflin–St Jeor 成人静息能耗公式（1990，PMID
          2305711）。估算结果仅供记录参考。只在点击并确认后保存当天的手动目标。
        </small>
        <div className="cols">
          <Field label="身高 (cm)" type="number" {...bind('height')} />
          <Field label="体重 (kg)" type="number" {...bind('weight')} />
          <Field label="年龄（19–78 岁）" type="number" {...bind('age')} />
          <Field label="公式参数">
            <Select options={{ '': '选择参数', m: '男性 +5', f: '女性 −161' }} {...bind('sex')} />
          </Field>
          <Field label="个人活动系数" type="number" step=".01" {...bind('factor')} />
        </div>
        <small>
          静息能耗 ≈ 10 × 体重 ＋ 6.25 × 身高 − 5 × 年龄 ＋
          性别参数。每日总消耗估算为静息能耗乘以你输入的活动系数。
        </small>
        <div className="between">
          <span>
            静息 {rest || '—'} · 每日总消耗 {total || '—'} 千卡
          </span>
          <Button disabled={!total || total <= 0} onClick={() => use(total)}>
            填入当天目标并核对
          </Button>
        </div>
      </div>
    </details>
  )
}
