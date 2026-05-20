import {
  Bell,
  Check,
  Coffee,
  Flame,
  Minimize2,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Target,
  Trash2,
  Volume2,
  Zap
} from 'lucide-react'
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, Dispatch, ReactElement, SetStateAction } from 'react'

type Phase = 'focus' | 'short' | 'long'

type Settings = {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  sessionsUntilLongBreak: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  notifications: boolean
  sound: boolean
  alwaysOnTop: boolean
  vividAlert: boolean
}

type Task = {
  id: string
  title: string
  completed: boolean
  createdAt: number
}

type Stats = {
  completedFocus: number
  completedBreaks: number
  focusMs: number
}

const DEFAULT_SETTINGS: Settings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  notifications: true,
  sound: true,
  alwaysOnTop: false,
  vividAlert: true
}

const DEFAULT_TASKS: Task[] = [
  {
    id: crypto.randomUUID(),
    title: '完成今天最重要的一件事',
    completed: false,
    createdAt: Date.now()
  }
]

const phaseCopy: Record<Phase, { label: string; kicker: string; icon: ReactElement }> = {
  focus: {
    label: '专注',
    kicker: '把注意力收回来',
    icon: <Target size={18} />
  },
  short: {
    label: '短休息',
    kicker: '站起来，喝口水',
    icon: <Coffee size={18} />
  },
  long: {
    label: '长休息',
    kicker: '真正离开屏幕几分钟',
    icon: <Flame size={18} />
  }
}

function restorePersistentValue<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback

  try {
    const parsed = JSON.parse(raw) as unknown

    if (Array.isArray(fallback)) {
      if (Array.isArray(parsed)) return parsed as T
      if (parsed && typeof parsed === 'object') return Object.values(parsed) as T
      return fallback
    }

    if (fallback && typeof fallback === 'object' && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...fallback, ...parsed } as T
    }

    return parsed as T
  } catch {
    return fallback
  }
}

function usePersistentState<T>(key: string, fallback: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    return restorePersistentValue(localStorage.getItem(key), fallback)
  })

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])

  return [value, setValue]
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function minutesToMs(minutes: number): number {
  return Math.round(minutes * 60 * 1000)
}

function durationFor(settings: Settings, phase: Phase): number {
  if (phase === 'focus') return minutesToMs(settings.focusMinutes)
  if (phase === 'short') return minutesToMs(settings.shortBreakMinutes)
  return minutesToMs(settings.longBreakMinutes)
}

function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function formatHours(ms: number): string {
  const hours = ms / 1000 / 60 / 60
  return hours < 1 ? `${Math.round(hours * 60)} 分钟` : `${hours.toFixed(1)} 小时`
}

function playChime(vivid: boolean): void {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return

  const audio = new AudioContextClass()
  const gain = audio.createGain()
  gain.connect(audio.destination)
  gain.gain.setValueAtTime(0.0001, audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(vivid ? 0.22 : 0.12, audio.currentTime + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 1.2)

  const notes = vivid ? [740, 932, 1174] : [554, 659]
  notes.forEach((frequency, index) => {
    const osc = audio.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = frequency
    osc.connect(gain)
    osc.start(audio.currentTime + index * 0.16)
    osc.stop(audio.currentTime + 0.48 + index * 0.16)
  })

  setTimeout(() => audio.close().catch(() => undefined), 1500)
}

export default function App(): ReactElement {
  const [settings, setSettings] = usePersistentState<Settings>('tomato-focus-settings', DEFAULT_SETTINGS)
  const [tasks, setTasks] = usePersistentState<Task[]>('tomato-focus-tasks', DEFAULT_TASKS)
  const [stats, setStats] = usePersistentState<Stats>('tomato-focus-stats', {
    completedFocus: 0,
    completedBreaks: 0,
    focusMs: 0
  })
  const [phase, setPhase] = useState<Phase>('focus')
  const [remainingMs, setRemainingMs] = useState(() => durationFor(settings, 'focus'))
  const [phaseEndsAt, setPhaseEndsAt] = useState<number | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [completedInRound, setCompletedInRound] = useState(0)
  const [taskDraft, setTaskDraft] = useState('')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(DEFAULT_TASKS[0]?.id ?? null)
  const [compact, setCompact] = useState(false)
  const [alertFlash, setAlertFlash] = useState(false)
  const finishingRef = useRef(false)

  const activeTask = tasks.find((task) => task.id === activeTaskId && !task.completed) ?? tasks.find((task) => !task.completed)
  const totalMs = durationFor(settings, phase)
  const progress = totalMs > 0 ? clamp(1 - remainingMs / totalMs, 0, 1) : 0
  const nextBreakIsLong = (completedInRound + 1) % settings.sessionsUntilLongBreak === 0

  const updateSetting = <K extends keyof Settings>(key: K, value: Settings[K]): void => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const enterPhase = useCallback(
    (nextPhase: Phase, autoRun: boolean) => {
      const nextDuration = durationFor(settings, nextPhase)
      setPhase(nextPhase)
      setRemainingMs(nextDuration)
      setPhaseEndsAt(autoRun ? Date.now() + nextDuration : null)
      setIsRunning(autoRun)
      window.focusBridge.setPreventSleep(autoRun && nextPhase === 'focus').catch(() => undefined)
    },
    [settings]
  )

  const start = useCallback(() => {
    setPhaseEndsAt(Date.now() + remainingMs)
    setIsRunning(true)
    window.focusBridge.setPreventSleep(phase === 'focus').catch(() => undefined)
  }, [phase, remainingMs])

  const pause = useCallback(() => {
    setPhaseEndsAt((endsAt) => {
      if (endsAt) setRemainingMs(Math.max(0, endsAt - Date.now()))
      return null
    })
    setIsRunning(false)
    window.focusBridge.setPreventSleep(false).catch(() => undefined)
  }, [])

  const reset = useCallback(() => {
    const duration = durationFor(settings, phase)
    setRemainingMs(duration)
    setPhaseEndsAt(null)
    setIsRunning(false)
    window.focusBridge.setPreventSleep(false).catch(() => undefined)
  }, [phase, settings])

  const finishPhase = useCallback(() => {
    if (finishingRef.current) return
    finishingRef.current = true

    const finishedFocus = phase === 'focus'
    const nextCompletedInRound = finishedFocus ? completedInRound + 1 : completedInRound
    const nextPhase: Phase = finishedFocus
      ? nextCompletedInRound % settings.sessionsUntilLongBreak === 0
        ? 'long'
        : 'short'
      : 'focus'
    const shouldAutoRun = finishedFocus ? settings.autoStartBreaks : settings.autoStartFocus
    const taskText = activeTask?.title ? `任务：${activeTask.title}` : '没有绑定任务'
    const title = finishedFocus ? '专注完成' : '休息结束'
    const body = finishedFocus
      ? `${taskText}。下一段：${phaseCopy[nextPhase].label}`
      : '回到专注。先选一个最小可推进的任务。'

    setIsRunning(false)
    setPhaseEndsAt(null)
    setRemainingMs(0)
    setStats((current) => ({
      completedFocus: current.completedFocus + (finishedFocus ? 1 : 0),
      completedBreaks: current.completedBreaks + (finishedFocus ? 0 : 1),
      focusMs: current.focusMs + (finishedFocus ? durationFor(settings, 'focus') : 0)
    }))
    if (finishedFocus) {
      setCompletedInRound(nextCompletedInRound)
    }

    window.focusBridge.setPreventSleep(false).catch(() => undefined)
    if (settings.sound) playChime(settings.vividAlert)
    if (settings.notifications) {
      window.focusBridge.notify({ title, body, urgent: settings.vividAlert }).catch(() => undefined)
    }
    if (settings.vividAlert) {
      setAlertFlash(true)
      window.setTimeout(() => setAlertFlash(false), 1400)
    }

    window.setTimeout(() => {
      enterPhase(nextPhase, shouldAutoRun)
      finishingRef.current = false
    }, 350)
  }, [activeTask?.title, completedInRound, enterPhase, phase, settings])

  const skip = useCallback(() => {
    finishPhase()
  }, [finishPhase])

  useEffect(() => {
    if (!isRunning || !phaseEndsAt) return undefined

    const tick = window.setInterval(() => {
      const nextRemaining = Math.max(0, phaseEndsAt - Date.now())
      setRemainingMs(nextRemaining)
      if (nextRemaining <= 0) finishPhase()
    }, 200)

    return () => window.clearInterval(tick)
  }, [finishPhase, isRunning, phaseEndsAt])

  useEffect(() => {
    if (!isRunning) {
      setRemainingMs(durationFor(settings, phase))
    }
  }, [
    isRunning,
    phase,
    settings.focusMinutes,
    settings.shortBreakMinutes,
    settings.longBreakMinutes
  ])

  useEffect(() => {
    window.focusBridge.setAlwaysOnTop(settings.alwaysOnTop).catch(() => undefined)
  }, [settings.alwaysOnTop])

  useEffect(() => {
    window.focusBridge.setCompact(compact).catch(() => undefined)
  }, [compact])

  useEffect(() => {
    return window.focusBridge.onTimerCommand((command) => {
      if (command === 'toggle') {
        if (isRunning) pause()
        else start()
      }
      if (command === 'reset') reset()
      if (command === 'skip') skip()
      if (command === 'compact-toggle') setCompact((current) => !current)
    })
  }, [isRunning, pause, reset, skip, start])

  const addTask = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const title = taskDraft.trim()
    if (!title) return

    const task: Task = {
      id: crypto.randomUUID(),
      title,
      completed: false,
      createdAt: Date.now()
    }
    setTasks((current) => [task, ...current])
    setActiveTaskId(task.id)
    setTaskDraft('')
  }

  const completeTask = (taskId: string): void => {
    setTasks((current) => current.map((task) => (task.id === taskId ? { ...task, completed: true } : task)))
    if (activeTaskId === taskId) {
      setActiveTaskId(null)
    }
  }

  const deleteTask = (taskId: string): void => {
    setTasks((current) => current.filter((task) => task.id !== taskId))
    if (activeTaskId === taskId) setActiveTaskId(null)
  }

  const pendingTasks = tasks.filter((task) => !task.completed)
  const doneTasks = tasks.filter((task) => task.completed)
  const ringStyle = useMemo(
    () => ({
      '--progress': progress
    }) as CSSProperties,
    [progress]
  )

  return (
    <main className={`app phase-${phase} ${compact ? 'is-compact' : ''} ${alertFlash ? 'is-alerting' : ''}`}>
      <div className="ambient" aria-hidden="true" />

      <section className="timer-shell">
        <header className="hero-bar">
          <div>
            <p className="eyebrow">Tomato Focus</p>
            <h1>{phaseCopy[phase].kicker}</h1>
          </div>
          <div className="window-actions">
            <button
              className={settings.alwaysOnTop ? 'icon-button is-active' : 'icon-button'}
              type="button"
              aria-label="窗口置顶"
              title="窗口置顶"
              onClick={() => updateSetting('alwaysOnTop', !settings.alwaysOnTop)}
            >
              <Pin size={18} />
            </button>
            <button
              className={compact ? 'icon-button is-active' : 'icon-button'}
              type="button"
              aria-label="紧凑模式"
              title="紧凑模式"
              onClick={() => setCompact((current) => !current)}
            >
              <Minimize2 size={18} />
            </button>
          </div>
        </header>

        <div className="timer-stage">
          <div className="phase-pill">
            {phaseCopy[phase].icon}
            <span>{phaseCopy[phase].label}</span>
          </div>

          <div className="timer-ring" style={ringStyle} aria-label={`剩余时间 ${formatClock(remainingMs)}`}>
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <circle className="ring-bg" cx="120" cy="120" r="106" />
              <circle className="ring-fg" cx="120" cy="120" r="106" pathLength="1" />
            </svg>
            <div className="clock">
              <span>{formatClock(remainingMs)}</span>
              <small>{isRunning ? '进行中' : '已暂停'}</small>
            </div>
          </div>

          <div className="active-task">
            <span>当前任务</span>
            <strong>{activeTask?.title ?? '先添加一个可完成的小任务'}</strong>
          </div>

          <div className="controls">
            <button className="primary-action" type="button" onClick={isRunning ? pause : start}>
              {isRunning ? <Pause size={22} /> : <Play size={22} />}
              {isRunning ? '暂停' : '开始'}
            </button>
            <button className="control-button" type="button" onClick={reset}>
              <RotateCcw size={19} />
              重置
            </button>
            <button className="control-button" type="button" onClick={skip}>
              <SkipForward size={19} />
              跳过
            </button>
          </div>
        </div>
      </section>

      <aside className="side-panel">
        <section className="panel-section task-section">
          <div className="section-title">
            <div>
              <p className="eyebrow">Today</p>
              <h2>任务队列</h2>
            </div>
            <span className="count-badge">{pendingTasks.length} 个待处理</span>
          </div>

          <form className="task-form" onSubmit={addTask}>
            <input
              value={taskDraft}
              onChange={(event) => setTaskDraft(event.target.value)}
              placeholder="输入下一段专注要推进的任务"
              aria-label="新增任务"
            />
            <button type="submit" aria-label="新增任务">
              <Plus size={18} />
            </button>
          </form>

          <div className="task-list">
            {pendingTasks.map((task) => (
              <div className={task.id === activeTask?.id ? 'task-row is-active' : 'task-row'} key={task.id}>
                <button className="task-main" type="button" onClick={() => setActiveTaskId(task.id)}>
                  <span className="task-dot" />
                  <span>{task.title}</span>
                </button>
                <button type="button" className="task-icon" aria-label="完成任务" onClick={() => completeTask(task.id)}>
                  <Check size={16} />
                </button>
                <button type="button" className="task-icon" aria-label="删除任务" onClick={() => deleteTask(task.id)}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {pendingTasks.length === 0 && <div className="empty-state">任务清空了。下一段只放一件事。</div>}
          </div>
        </section>

        <section className="panel-section stats-section">
          <div className="metric">
            <span>专注轮次</span>
            <strong>{stats.completedFocus}</strong>
          </div>
          <div className="metric">
            <span>累计专注</span>
            <strong>{formatHours(stats.focusMs)}</strong>
          </div>
          <div className="metric">
            <span>下次休息</span>
            <strong>{nextBreakIsLong ? '长休息' : '短休息'}</strong>
          </div>
        </section>

        <section className="panel-section settings-section">
          <div className="section-title">
            <div>
              <p className="eyebrow">Rules</p>
              <h2>节奏与提醒</h2>
            </div>
          </div>

          <div className="duration-grid">
            <label>
              专注
              <input
                type="number"
                min={1}
                max={120}
                value={settings.focusMinutes}
                onChange={(event) => updateSetting('focusMinutes', clamp(Number(event.target.value), 1, 120))}
              />
            </label>
            <label>
              短休
              <input
                type="number"
                min={1}
                max={60}
                value={settings.shortBreakMinutes}
                onChange={(event) => updateSetting('shortBreakMinutes', clamp(Number(event.target.value), 1, 60))}
              />
            </label>
            <label>
              长休
              <input
                type="number"
                min={1}
                max={90}
                value={settings.longBreakMinutes}
                onChange={(event) => updateSetting('longBreakMinutes', clamp(Number(event.target.value), 1, 90))}
              />
            </label>
            <label>
              长休间隔
              <input
                type="number"
                min={2}
                max={12}
                value={settings.sessionsUntilLongBreak}
                onChange={(event) => updateSetting('sessionsUntilLongBreak', clamp(Number(event.target.value), 2, 12))}
              />
            </label>
          </div>

          <div className="toggle-list">
            <Toggle
              icon={<Bell size={17} />}
              label="系统通知"
              checked={settings.notifications}
              onChange={(checked) => updateSetting('notifications', checked)}
            />
            <Toggle
              icon={<Volume2 size={17} />}
              label="提示音"
              checked={settings.sound}
              onChange={(checked) => updateSetting('sound', checked)}
            />
            <Toggle
              icon={<Zap size={17} />}
              label="醒目提醒"
              checked={settings.vividAlert}
              onChange={(checked) => updateSetting('vividAlert', checked)}
            />
            <Toggle
              label="休息自动开始"
              checked={settings.autoStartBreaks}
              onChange={(checked) => updateSetting('autoStartBreaks', checked)}
            />
            <Toggle
              label="专注自动开始"
              checked={settings.autoStartFocus}
              onChange={(checked) => updateSetting('autoStartFocus', checked)}
            />
          </div>
        </section>

        {doneTasks.length > 0 && (
          <section className="done-strip">
            已完成 {doneTasks.length} 个任务
            <button type="button" onClick={() => setTasks((current) => current.filter((task) => !task.completed))}>
              清理
            </button>
          </section>
        )}
      </aside>
    </main>
  )
}

function Toggle({
  checked,
  icon,
  label,
  onChange
}: {
  checked: boolean
  icon?: ReactElement
  label: string
  onChange: (checked: boolean) => void
}): ReactElement {
  return (
    <label className="toggle-row">
      <span>
        {icon}
        {label}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}
