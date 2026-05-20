/// <reference types="vite/client" />

type TimerCommand = 'toggle' | 'reset' | 'skip' | 'compact-toggle'

interface Window {
  webkitAudioContext?: typeof AudioContext
  focusBridge: {
    notify: (payload: { title: string; body: string; urgent?: boolean }) => Promise<boolean>
    setAlwaysOnTop: (enabled: boolean) => Promise<boolean>
    setCompact: (enabled: boolean) => Promise<boolean>
    setPreventSleep: (enabled: boolean) => Promise<boolean>
    onTimerCommand: (handler: (command: TimerCommand) => void) => () => void
  }
}
