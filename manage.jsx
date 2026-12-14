import React, { useState, useEffect, useRef } from 'react'
import { Lock, Shield, ArrowUp, FileDown } from 'lucide-react'
import { pages, useApp, Title, Select, Field, Button, Small, id, Modal } from './ui.jsx'
import { modules, day, moduleOf } from './shared.mjs'
import { download } from './client/download.mjs'
const sections = { ...modules, notes: '便签', review: '复盘' }
export function Locked({ snap, post, message }) {
  const [p, set] = useState('')
  return (
    <div className="app centerScreen" style={{ '--brand': '#356cf6' }}>
      <form
        className="card fields"
        onSubmit={(e) => {
          e.preventDefault()
          post('unlock', { password: p })
        }}
      >
        <Title icon={Lock}>Dayflow · 已锁定</Title>
        <p>当前电脑的工作台处于隐私模式。</p>
        {snap.access.password && (
          <Field
            label="访问密码"
            autoFocus
            required
            type="password"
            value={p}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {snap.access.mode === 'partial' && (
          <details>
            <summary>查看其他模块 · 只读</summary>
            <div className="scrollArea">
              {snap.records
                .filter((x) => !x.deleted)
                .map((x) => (
                  <p key={x.id}>
                    {sections[moduleOf(x)]} · {x.title}
                  </p>
                ))}
            </div>
          </details>
        )}
        <small>{message}</small>
        <button className="btn primary">解锁工作台</button>
      </form>
    </div>
  )
}
export function Security() {
  const { snap, post, toast } = useApp(),
    g = snap.access
  const [a, set] = useState({ ...g, current: '', next: '', confirm: '' })
  const bind = (k) => ({ value: a[k], onChange: (e) => set({ ...a, [k]: e.target.value }) })
  return (
    <section className="card settings">
      <Title icon={Shield}>访问保护</Title>
      <form
        className="fields"
        onSubmit={async (e) => {
          e.preventDefault()
          if (a.next !== a.confirm) return toast('新密码不一致')
          if (g.password && !a.next && !window.confirm('确实移除工作台的访问密码？')) return
          if (await post('security', { ...a, password: a.next })) {
            toast('保护设置已保存')
            set({ ...a, next: '', current: '', confirm: '' })
          }
        }}
      >
        <p>
          访问密码用于本机程序与浏览器界面。普通记录、图片和普通备份仍可从磁盘读取。需要单独加密的内容请在便签的「加密便签」里新建。请妥善保存密码。
        </p>
        {g.password && <Field label="当前访问密码" type="password" required {...bind('current')} />}
        <div className="cols">
          <Field label="新密码（留空不设密码）" type="password" minLength={6} {...bind('next')} />
          <Field label="再次输入" type="password" {...bind('confirm')} />
        </div>
        <Field
          type="number"
          label="闲置自动锁定（分钟，设密码后生效，0 关闭）"
          min={0}
          {...bind('minutes')}
        />
        <b>选择隐私模式下隐藏的模块</b>
        <div className="row wrap">
          {Object.entries(sections).map(([k, s]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={a.modules.includes(k)}
                onChange={(e) =>
                  set({
                    ...a,
                    modules: e.target.checked ? [...a.modules, k] : a.modules.filter((x) => x !== k),
                  })
                }
              />
              {s}
            </label>
          ))}
        </div>
        <small>模块锁期间仅可浏览未锁记录的文字，复盘、附件、编辑与导出暂停。在右上角解锁。</small>
        <div className="actions">
          <Button onClick={() => post('lock', { partial: true })}>按已保存配置锁定</Button>
          <button className="btn primary">保存保护设置</button>
        </div>
      </form>
    </section>
  )
}
export function Transfer() {
  const { all, save, toast, post } = useApp()
  const [scope, S] = useState(''),
    [staged, stage] = useState([]),
    [replace, set] = useState(false)
  const matches = (r) =>
    r &&
    r.id &&
    r.title != null &&
    r.type &&
    !['vault', 'settings', 'timer', 'draft', 'training'].includes(r.type) &&
    (!scope || scope === moduleOf(r))
  const rows = all.filter((r) => matches(r) && !r.deleted)
  const csv = (x) => '"' + x.replaceAll('"', '""') + '"'
  const exportData = (ext) =>
    download(
      'Dayflow-' + day() + '.' + ext,
      ext === 'json'
        ? JSON.stringify(rows, null, 2)
        : '\ufeff"模块","类型","记录 JSON"\r\n' +
            rows
              .map((r) => [sections[moduleOf(r)] || '其他', r.type, JSON.stringify(r)].map(csv).join(','))
              .join('\r\n'),
    )
  async function read(file) {
    if (!file) return
    try {
      const raw = (await file.text()).replace(/^\uFEFF/, '')
      const input = file.name.endsWith('.csv')
        ? raw
            .trim()
            .split(/\r?\n/)
            .slice(1)
            .map((l) => {
              try {
                return JSON.parse(
                  l
                    .match(/"(?:[^"]|"")*"/g)[2]
                    .slice(1, -1)
                    .replaceAll('""', '"'),
                )
              } catch {
                return null
              }
            })
        : JSON.parse(raw)
      if (!Array.isArray(input) || input.length > 1000) throw Error()
      const seen = new Set()
      stage(
        input.map((r) => {
          const old = all.find((a) => a.id === r?.id)
          const bad =
            !matches(r) ||
            seen.has(r.id) ||
            (old && old.type !== r.type) ||
            r.deleted ||
            (r.type === 'note' && typeof r.body !== 'string') ||
            (r.type === 'workout' && !Array.isArray(r.sets))
          if (r) seen.add(r.id)
          return { r, old, bad }
        }),
      )
    } catch {
      stage([])
      toast('请选择 Dayflow 导出的 JSON 或 CSV，单次最多 1000 条')
    }
  }
  const selected = staged.filter((v) => !v.bad && (!v.old || replace))
  return (
    <section className="card fields">
      <Title icon={FileDown}>按模块迁移记录</Title>
      <p>
        仅导入来自自己工作台的文件。普通记录保留引用编号，图片、加密便签、计时与设置请用完整备份迁移。缺少必需关联时整批取消。
      </p>
      <Select
        options={{ '': '所有业务模块', ...sections }}
        value={scope}
        onChange={(e) => {
          S(e.target.value)
          stage([])
        }}
      />
      <div className="row">
        <Button onClick={() => exportData('json')}>导出 JSON</Button>
        <Button onClick={() => exportData('csv')}>导出 CSV</Button>
        <label className="btn light">
          预览导入
          <input hidden type="file" accept=".json,.csv" onChange={(e) => read(e.target.files[0])} />
        </label>
      </div>
      {staged.length > 0 && (
        <>
          <label>
            <input type="checkbox" checked={replace} onChange={() => set(!replace)} /> 覆盖同编号记录
          </label>
          <div className="scrollArea">
            {staged.map(({ r, old, bad }, i) => (
              <p key={i}>
                {i + 1} · {bad ? '无效或不在范围内' : old ? (replace ? '覆盖' : '跳过重复') : '新增'}　
                {String(r?.title || '')}
              </p>
            ))}
          </div>
          <Button
            kind="primary"
            disabled={!selected.length}
            onClick={async () => {
              if (!(await post('backup', {}))) return
              const order = { project: 1, game: 1, note: 1, task: 2, meal: 3, workout: 3, expense: 3 }
              const list = selected
                .map(({ old, r }) => ({ ...r, rev: old?.rev || 0 }))
                .sort((a, b) => (order[a.type] || 0) - (order[b.type] || 0))
              if (
                await save(
                  list,
                  '已导入 ' + list.length + ' 条，跳过 ' + (staged.length - list.length) + ' 条',
                )
              )
                stage([])
            }}
          >
            备份并导入 {selected.length} 条
          </Button>
        </>
      )}
    </section>
  )
}
export function Maintenance() {
  const { api, toast, open, post } = useApp(),
    [info, set] = useState()
  const read = () =>
    api('health')
      .then(set)
      .catch((e) => toast(e.message))
  return (
    <section className="card fields">
      <Button onClick={read}>检查数据库、附件与操作历史</Button>
      {info && (
        <>
          <b>SQLite 完整性通过 · 主文件 {(info.size / 1048576).toFixed(2)} MB</b>
          <p>
            附件 {info.assets.length} 个 ·{' '}
            {(info.assets.reduce((s, r) => s + r.bytes, 0) / 1048576).toFixed(2)} MB · 缺失或损坏{' '}
            {info.missing.length} 个
          </p>
          <details>
            <summary>附件引用与体积</summary>
            {info.assets.map((a) => (
              <p key={a.id}>
                {a.id.slice(0, 16)} · {a.mime} · {a.bytes} B · {a.refs} 处引用{' '}
                {info.missing.some((x) => x.id === a.id) ? '异常' : ''}
              </p>
            ))}
          </details>
          <details>
            <summary>清理未引用附件 · {info.unused.length} 个</summary>
            <small>
              仅列出超过七天，且记录、草稿、回收站和便签历史中均未引用的文件。清理前会建立完整备份。
            </small>
            {info.unused.map((a) => (
              <div key={a.id} className="row">
                <a className="link" download={a.id} href={'/files/' + a.id}>
                  {a.id.slice(0, 16)} · {a.mime} · {a.bytes} B
                </a>
                <Button
                  kind="danger"
                  onClick={async () => {
                    if (
                      window.confirm('确认备份后清理该附件？') &&
                      (await post('clean-asset', { id: a.id }))
                    ) {
                      toast('已备份并清理')
                      read()
                    }
                  }}
                >
                  备份并清理
                </Button>
              </div>
            ))}
          </details>
          <details>
            <summary>近期操作</summary>
            {info.history.map((h) => (
              <p key={h.seq}>
                #{h.seq}　{new Date(h.at_ms).toLocaleString()}　{h.kind}
              </p>
            ))}
          </details>
        </>
      )}
      <details>
        <summary>重置工作台</summary>
        <p>先创建一份完整备份，再切换到全新的空白工作台。历史备份仍会保留。</p>
        <Button kind="danger" onClick={() => open(<ResetData />)}>
          核对重置范围
        </Button>
      </details>
    </section>
  )
}
function ResetData() {
  const { snap, post, close } = useApp()
  const [password, P] = useState(''),
    [confirm, C] = useState('')
  return (
    <Modal name="清空当前记录" close={close}>
      <div className="fields">
        <p>
          当前工作台共有 {snap.records.length}{' '}
          条记录（含回收站与草稿）。全部模块、图片、偏好和加密便签将退出当前工作区，访问密码与备份保留。此操作不会擦除硬盘旧副本。
        </p>
        {snap.access.password && (
          <Field label="访问密码" type="password" value={password} onChange={(e) => P(e.target.value)} />
        )}
        <Field label="请输入“清空当前记录”" value={confirm} onChange={(e) => C(e.target.value)} />
        <Button
          kind="danger"
          disabled={confirm !== '清空当前记录'}
          onClick={() => {
            if (window.confirm('确认先备份，再开启空白工作台？'))
              post('reset', { password, confirm, seq: snap.seq })
          }}
        >
          确认重置
        </Button>
      </div>
    </Modal>
  )
}
export function Preferences() {
  const { prefs, configure, toast, api, upload } = useApp()
  const [o, set] = useState(prefs)
  const bind = (k) => ({
    value: o[k] ?? '',
    onChange: (e) => set({ ...o, [k]: e.target.type === 'number' ? +e.target.value : e.target.value }),
  })
  const order = o.order || pages.map((_, i) => i)
  return (
    <section className="card settings fields">
      <Title icon={Shield}>导航与自动化</Title>
      <div className="cols">
        <Field label="启动页">
          <Select options={pages} {...bind('startPage')} />
        </Field>
        <Field label="自动备份">
          <Select options={{ day: '每天', week: '每七天', manual: '仅手动' }} {...bind('backupEvery')} />
        </Field>
      </div>
      <div className="cols">
        <Field label="自动备份保留份数" type="number" min="1" {...bind('backupCount')} />
        <Field label="单次游戏提醒（分钟）" type="number" min="1" {...bind('gameLimit')} />
      </div>
      <div className="cols">
        <Field label="免打扰开始" type="time" {...bind('quietStart')} />
        <Field label="免打扰结束" type="time" {...bind('quietEnd')} />
      </div>
      <div className="row wrap">
        <Button
          onClick={async () => {
            if (!window.Notification) return toast('浏览器不支持系统通知')
            const v = await Notification.requestPermission()
            set({ ...o, notify: v === 'granted' })
            toast(v === 'granted' ? '已允许系统通知' : '保留页面内提醒')
          }}
        >
          申请浏览器通知权限
        </Button>
        <label>
          <input type="checkbox" checked={!!o.notify} onChange={() => set({ ...o, notify: !o.notify })} />{' '}
          浏览器通知
        </label>
        <label>
          <input type="checkbox" checked={!!o.sound} onChange={() => set({ ...o, sound: !o.sound })} />{' '}
          提示音
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!o.desktop}
            onChange={() => set({ ...o, desktop: !o.desktop })}
          />{' '}
          关闭浏览器后由本机程序发送 Windows 提醒
        </label>
      </div>
      <b>到点结算规则</b>
      <div className="cols">
        {Object.entries(modules).map(([k, s]) => (
          <Field key={k} label={s}>
            <Select
              options={{ '': '按类型默认', stay: '保留原日', move: '顺延', skip: '跳过' }}
              value={o.rules?.[k] || ''}
              onChange={(e) => set({ ...o, rules: { ...o.rules, [k]: e.target.value } })}
            />
          </Field>
        ))}
      </div>
      <b>背景与标识</b>
      <details>
        <summary>快捷键 · 修改搜索和页面跳转</summary>
        <Field label="搜索">
          <Select
            options={{ k: 'Ctrl + K', j: 'Ctrl + J', b: 'Ctrl + B', i: 'Ctrl + I', '/': 'Ctrl + /' }}
            {...bind('searchKey')}
          />
        </Field>
        <small>选择其他页面时，原来的页面会与它交换快捷键。</small>
        <div className="cols">
          {pages.map((name, index) => (
            <Field key={index} label={'Alt + ' + (index + 1)}>
              <Select
                options={pages}
                value={o.altKeys?.[index + 1] ?? index}
                onChange={(e) => {
                  const keys = { ...o.altKeys }
                  const other = pages.findIndex((s, j) => (keys[j + 1] ?? j) === +e.target.value)
                  keys[other + 1] = keys[index + 1] ?? index
                  keys[index + 1] = +e.target.value
                  set({ ...o, altKeys: keys })
                }}
              />
            </Field>
          ))}
        </div>
        <Button onClick={() => set({ ...o, altKeys: {}, searchKey: 'k' })}>恢复快捷键</Button>
      </details>
      <details>
        <summary>横幅动效与组件</summary>
        <div className="cols">
          <Field label="氛围效果">
            <Select
              options={{
                '': '静态',
                season: '跟随季节',
                snow: '飘雪',
                leaf: '落叶',
                star: '星光',
                cloud: '浮云',
              }}
              {...bind('weatherFx')}
            />
          </Field>
          <Field label="横幅高度（像素）" type="number" min="185" max="450" {...bind('bannerHeight')} />
          <Field label="问候语位置">
            <Select options={{ left: '左上方', right: '右上方' }} {...bind('greetSide')} />
          </Field>
          <Field label="时钟样式">
            <Select
              options={{ seconds: '时分秒', minute: '时分', hide: '隐藏时钟' }}
              {...bind('clockStyle')}
            />
          </Field>
          <label>
            <input
              type="checkbox"
              checked={!!o.noStats}
              onChange={() => set({ ...o, noStats: !o.noStats })}
            />{' '}
            隐藏横幅数据
          </label>
        </div>
      </details>
      <div className="cols">
        <Field label="工作台名称" maxLength={12} {...bind('appTitle')} />
        <Field label="背景显示">
          <Select
            options={{ hero: '自然横幅', full: '全屏壁纸', clean: '简约渐变' }}
            {...bind('background')}
          />
        </Field>
        <Field label="全屏亮度 (%)" type="number" min={20} max={150} {...bind('brightness')} />
        <Field label="全屏模糊 (px)" type="number" min={0} max={30} {...bind('blur')} />
      </div>
      <div className="row">
        <label className="btn">
          添加壁纸
          <input
            type="file"
            multiple
            hidden
            accept="image/*"
            onChange={async (e) => {
              const images = [...(o.wallpapers || [])]
              for (const f of e.target.files) {
                const hash = await upload(f)
                if (hash && !images.includes(hash)) images.push(hash)
              }
              set({ ...o, wallpapers: images, background: 'full' })
            }}
          />
        </label>
        <Select options={{ day: '每日轮换', time: '每六小时轮换' }} {...bind('rotation')} />
      </div>
      <div className="row wrap">
        {o.wallpapers?.map((hash, i) => (
          <button
            key={hash}
            onClick={() =>
              set({
                ...o,
                wallpapers: o.wallpapers.filter((x) => x !== hash),
                wallByPage: Object.fromEntries(
                  Object.entries(o.wallByPage || {}).filter(([k, v]) => v !== hash),
                ),
              })
            }
          >
            <img className="tilePic" src={'/files/' + hash} /> {i + 1} · 移除
          </button>
        ))}
      </div>
      {o.wallpapers?.length > 0 && (
        <details>
          <summary>为模块固定壁纸</summary>
          <div className="cols">
            {pages.map((s, i) => (
              <Field key={i} label={s}>
                <Select
                  options={{
                    '': '轮换',
                    ...Object.fromEntries(o.wallpapers.map((x, j) => [x, '壁纸 ' + (j + 1)])),
                  }}
                  value={o.wallByPage?.[i] || ''}
                  onChange={(e) => set({ ...o, wallByPage: { ...o.wallByPage, [i]: e.target.value } })}
                />
              </Field>
            ))}
          </div>
        </details>
      )}
      <b>侧栏顺序与显示</b>
      <div className="cols">
        {order.map((n, i) => (
          <div className="between" key={n}>
            <label>
              <input
                type="checkbox"
                disabled={n === 8}
                checked={!o.hide?.includes(n)}
                onChange={(e) =>
                  set({
                    ...o,
                    hide: e.target.checked ? o.hide.filter((x) => x !== n) : [...(o.hide || []), n],
                  })
                }
              />
              {pages[n]}
            </label>
            <Small
              title="上移"
              icon={ArrowUp}
              disabled={!i}
              onClick={() => {
                const a = order.slice()
                a.splice(i, 1)
                a.splice(i - 1, 0, n)
                set({ ...o, order: a })
              }}
            />
          </div>
        ))}
      </div>
      <div className="cols">
        <Field label="字体">
          <Select
            options={{ '': '系统默认', 'Microsoft YaHei': '微软雅黑', SimSun: '宋体', KaiTi: '楷体' }}
            {...bind('font')}
          />
        </Field>
        <Field label="卡片圆角 (px)" type="number" min="0" max="40" {...bind('radius')} />
        <Field label="卡片间距" type="number" min="8" max="35" {...bind('space')} />
        <Field label="玻璃不透明度 (%)" type="number" min="55" max="100" {...bind('opacity')} />
      </div>
      <label className="btn">
        上传头像
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const avatar = await upload(e.target.files[0])
            if (avatar) set({ ...o, avatar })
          }}
        />
      </label>
      <div className="actions">
        <Button onClick={() => set({ ...o, order: null, hide: [], startPage: 0 })}>恢复导航默认值</Button>
        <Button
          kind="primary"
          onClick={async () => {
            const r = await configure(o, '偏好已保存')
            if (r) set(r)
          }}
        >
          保存偏好
        </Button>
      </div>
    </section>
  )
}
export function useAlarms({ snap, prefs, tasks, timer, of, toast, post, now, today }) {
  const seen = useRef(new Set())
  useEffect(() => {
    if (!snap || snap.access.mode) return
    const h = new Date(now).toTimeString().slice(0, 5),
      dt = today + 'T' + h
    const quiet =
      prefs.quietStart &&
      prefs.quietEnd &&
      (prefs.quietStart < prefs.quietEnd
        ? h >= prefs.quietStart && h < prefs.quietEnd
        : h >= prefs.quietStart || h < prefs.quietEnd)
    function ping(k, text) {
      if (quiet || seen.current.has(k) || (document.hidden && document.visibilityState === 'prerender'))
        return
      seen.current.add(k)
      toast(text)
      if (prefs.notify && window.Notification?.permission === 'granted')
        try {
          new Notification('Dayflow', { body: '你有一项新的提醒', tag: k })
        } catch {}
      if (prefs.sound)
        try {
          const a = new AudioContext(),
            s = a.createOscillator(),
            g = a.createGain()
          g.gain.value = 0.08
          s.connect(g).connect(a.destination)
          s.start()
          s.stop(a.currentTime + 0.25)
          s.onended = () => a.close()
        } catch {}
    }
    if (h === prefs.reviewAt) ping(today, '该复盘今天的收获了')
    for (const t of [...tasks, ...of('note')])
      if (!['done', 'skipped', 'cancelled'].includes(t.state) && t.remind === dt) ping(t.id + dt, t.title)
    if (
      timer?.kind === 'play' &&
      timer.started &&
      now - timer.started + timer.elapsed >= prefs.gameLimit * 60000
    )
      ping(timer.id, '已到游戏计时提醒时间')
  }, [Math.floor(now / 5000), snap?.seq])
  useEffect(() => {
    if (!snap?.access.password || snap.access.mode) return
    let last = 0
    function active() {
      if (Date.now() - last > 10000) {
        last = Date.now()
        post('pulse', {})
      }
    }
    const keys = ['pointerdown', 'keydown', 'mousemove', 'wheel']
    keys.forEach((k) => window.addEventListener(k, active))
    return () => keys.forEach((k) => window.removeEventListener(k, active))
  }, [snap?.policy, snap?.access.password])
}
