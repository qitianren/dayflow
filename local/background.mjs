import { day, clock, timerSegments } from '../shared.mjs'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'

// Each service instance owns its own timers. Always dereference data.store after restore.
export function createBackground(data, { broadcast, canNotify, checkIdle, warn }) {
  let alarm
  const intervals = []
  function heartbeat() {
    try {
      data.store.heartbeat(Date.now())
    } catch {
      warn('计时检查点保存失败')
    }
  }
  function recoverTimer() {
    const store = data.store,
      t = store.runningTimer()
    if (!t) return
    const checkpoint = store.checkpoint()
    const stopAt = Math.max(
      t.started,
      checkpoint?.session === t.id ? Math.min(Date.now(), checkpoint.at_ms) : t.started,
    )
    const periods = timerSegments(t, stopAt)
    const elapsed = periods.reduce((n, [a, b]) => n + b - a, 0)
    if (!t.limit || elapsed < t.limit * 1000)
      store.commit([{ ...t, started: null, periods, elapsed, recovered: true }], randomUUID())
  }
  function schedule() {
    clearTimeout(alarm)
    const t = data.store.runningTimer()
    if (t?.limit && t.started) {
      const wait = t.started + t.limit * 1000 - (t.elapsed || 0) - Date.now()
      alarm = setTimeout(tick, Math.max(50, Math.min(wait, 2147483647)))
    }
  }
  let notified = ''
  function notifyClosed() {
    if (!canNotify() || process.platform !== 'win32' || process.env.DAYFLOW_NO_BROWSER) return
    const p = data.store.list('preferences')[0]
    if (!p?.desktop) return
    const h = clock(new Date()),
      dt = day() + 'T' + h
    if (
      dt === notified ||
      (p.quietStart &&
        p.quietEnd &&
        (p.quietStart < p.quietEnd
          ? h >= p.quietStart && h < p.quietEnd
          : h >= p.quietStart || h < p.quietEnd))
    )
      return
    const records = data.store.list().filter((x) => !x.deleted)
    if (
      !records.some((x) => x.remind === dt && !['done', 'skipped', 'cancelled'].includes(x.state)) &&
      !(
        h === (p.reviewAt || '22:00') &&
        !records.some((r) => r.type === 'review' && r.day === day() && r.finished)
      )
    )
      return
    notified = dt
    // No user content, passwords or arguments from records enter the Windows process.
    const cmd =
      "Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; $n.ShowBalloonTip(8000,'Dayflow','工作台有一项到期提醒，请打开查看。',[System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 9; $n.Dispose()"
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', cmd],
      { windowsHide: true },
      (e) => {
        if (e) warn('Windows 通知不可用，请查看应用内提醒')
      },
    )
  }
  function tick() {
    try {
      const changed = data.store.tick(),
        before = data.last,
        previousError = data.mirrorError
      schedule()
      data.auto()
      notifyClosed()
      if (changed || before !== data.last || previousError !== data.mirrorError) broadcast()
    } catch (e) {
      warn(e.status ? e.message : '自动结算或备份失败，请检查数据目录')
      broadcast()
    }
  }

  function start() {
    recoverTimer()
    tick()
    intervals.push(
      setInterval(heartbeat, 15000).unref(),
      setInterval(checkIdle, 5000).unref(),
      setInterval(tick, 30000).unref(),
    )
  }
  function close() {
    clearTimeout(alarm)
    intervals.forEach(clearInterval)
    heartbeat()
  }
  return { start, close, schedule, heartbeat, recoverTimer }
}
